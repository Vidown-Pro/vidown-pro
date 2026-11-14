import { useEffect, useState } from 'react'
import { AlertCircle, Download } from 'lucide-react'
import { toast } from 'sonner'
import type { DownloadOptions, HeightOption, JobError, Preview, Settings } from '@shared/types'
import { DEFAULT_OPTIONS } from '@shared/presets'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { saveSettings } from '@/lib/store'
import { errorMessage } from '@/lib/utils'
import { OptionsPanel } from './OptionsPanel'
import { PlaylistPreview } from './PlaylistPreview'
import { VideoPreview } from './VideoPreview'

export interface PreviewRequest {
  url: string
  choice?: 'video' | 'playlist'
}
type Load = { status: 'loading' } | { status: 'error'; error: JobError } | { status: 'ready'; preview: Preview }

// A playlist's quality is a rule for every video ("720p or the best below it").
const PLAYLIST_HEIGHTS: HeightOption[] = [2160, 1440, 1080, 720, 480, 360].map((height) => ({ height }))

export function initialOptions(s: Settings): DownloadOptions {
  return s.lastOptions ?? s.presets.find((p) => p.id === s.defaultPresetId)?.options ?? DEFAULT_OPTIONS
}

export function PreviewSheet({ request, settings, onClose }: { request: PreviewRequest | null; settings: Settings; onClose: () => void }): React.JSX.Element {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [options, setOptions] = useState<DownloadOptions>(() => initialOptions(settings))
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!request) return
    let live = true
    setLoad({ status: 'loading' })
    setOptions(initialOptions(settings))
    window.api
      .preview(request.url, request.choice)
      .then((r) => {
        if (!live) return
        if (!r.ok) return setLoad({ status: 'error', error: r.error })
        setLoad({ status: 'ready', preview: r.preview })
        // "only new videos": anything downloaded before starts unchecked
        if (r.preview.kind === 'playlist') setSelected(new Set(r.preview.entries.filter((e) => !e.downloadedAt).map((e) => e.key)))
      })
      .catch((e) => live && setLoad({ status: 'error', error: { kind: 'unknown', message: errorMessage(e), details: '' } }))
    return () => {
      live = false
    }
    // settings intentionally not a dependency: re-fetch only when the link changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, attempt])

  const preview = load.status === 'ready' ? load.preview : null
  const savePreset = (name: string): void => {
    saveSettings({ presets: [...settings.presets, { id: crypto.randomUUID(), name, builtIn: false, options }] })
      .then(() => toast.success(`Saved preset “${name}”`))
      .catch((e) => toast.error(errorMessage(e)))
  }
  const count = preview?.kind === 'playlist' ? selected.size : 1

  const download = async (): Promise<void> => {
    if (!request || !preview) return
    setBusy(true)
    try {
      const selectedKeys = preview.kind === 'playlist' ? preview.entries.filter((e) => selected.has(e.key)).map((e) => e.key) : undefined
      const r = await window.api.addJobs({ url: request.url, options, selectedKeys })
      void saveSettings({ lastOptions: options })
      if (r.added) toast.success(r.added === 1 ? 'Added to downloads' : `Added ${r.added} videos`)
      if (r.duplicates) toast.info(r.duplicates === 1 ? 'Already in the queue with these options' : `${r.duplicates} were already in the queue`)
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!request} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-115 flex-col gap-0 sm:max-w-115">
        <SheetHeader className="border-b">
          <SheetTitle>{preview?.kind === 'playlist' ? 'New playlist download' : 'New download'}</SheetTitle>
          <SheetDescription className="truncate">{request?.url}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4">
          {load.status === 'loading' && (
            <div className="space-y-3" aria-busy="true" aria-label="Loading video info">
              <div className="flex gap-3">
                <Skeleton className="aspect-video w-40 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-40 w-full" />
              <p className="text-[12px] text-muted-foreground">Getting info from YouTube — big playlists can take a little while.</p>
            </div>
          )}
          {load.status === 'error' && (
            <div className="space-y-3 pt-6 text-center">
              <AlertCircle aria-hidden className="mx-auto size-8 text-destructive" />
              <p className="font-medium">Couldn&apos;t load this link</p>
              <p className="text-[13px] text-muted-foreground">{load.error.message}</p>
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          )}
          {preview?.kind === 'video' && (
            <div className="space-y-5">
              <VideoPreview video={preview} />
              <OptionsPanel
                options={options}
                onChange={setOptions}
                heights={preview.heights}
                audioSizes={preview.audioSizes}
                durationSec={preview.durationSec}
                subtitleLangs={preview.subtitleLangs}
                presets={settings.presets}
                onSavePreset={savePreset}
              />
            </div>
          )}
          {preview?.kind === 'playlist' && (
            <div className="space-y-5">
              <PlaylistPreview playlist={preview} selected={selected} onChange={setSelected} />
              <OptionsPanel options={options} onChange={setOptions} heights={PLAYLIST_HEIGHTS} showSizes={false} presets={settings.presets} onSavePreset={savePreset} />
            </div>
          )}
        </div>

        <SheetFooter className="border-t">
          <Button disabled={!preview || busy || count === 0} onClick={download} className="w-full">
            <Download aria-hidden />
            {preview?.kind === 'playlist' ? `Download ${count} video${count === 1 ? '' : 's'}` : 'Download'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
