import { useEffect, useState } from 'react'
import { AlertCircle, Download, ListVideo } from 'lucide-react'
import { toast } from 'sonner'
import type { DownloadOptions, JobError, Preview, Settings } from '@shared/types'
import { DEFAULT_OPTIONS } from '@shared/presets'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { saveSettings } from '@/lib/store'
import { errorMessage } from '@/lib/utils'
import { OptionsPanel } from './OptionsPanel'
import { VideoPreview } from './VideoPreview'

type Load = { status: 'loading' } | { status: 'error'; error: JobError } | { status: 'ready'; preview: Preview }

export function initialOptions(s: Settings): DownloadOptions {
  return s.lastOptions ?? s.presets.find((p) => p.id === s.defaultPresetId)?.options ?? DEFAULT_OPTIONS
}

export function PreviewSheet({ url, settings, onClose }: { url: string | null; settings: Settings; onClose: () => void }): React.JSX.Element {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [options, setOptions] = useState<DownloadOptions>(() => initialOptions(settings))
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!url) return
    let live = true
    setLoad({ status: 'loading' })
    setOptions(initialOptions(settings))
    window.api
      .preview(url)
      .then((r) => live && setLoad(r.ok ? { status: 'ready', preview: r.preview } : { status: 'error', error: r.error }))
      .catch((e) => live && setLoad({ status: 'error', error: { kind: 'unknown', message: errorMessage(e), details: '' } }))
    return () => {
      live = false
    }
    // settings intentionally not a dependency: re-fetch only when the link changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, attempt])

  const download = async (): Promise<void> => {
    if (!url) return
    setBusy(true)
    try {
      const r = await window.api.addJobs({ url, options })
      void saveSettings({ lastOptions: options })
      if (r.added) toast.success(r.added === 1 ? 'Added to downloads' : `Added ${r.added} videos`)
      else toast.info('Already in the queue with these options')
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const video = load.status === 'ready' && load.preview.kind === 'video' ? load.preview : null

  return (
    <Sheet open={!!url} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-[440px] flex-col gap-0 sm:max-w-[440px]">
        <SheetHeader className="border-b">
          <SheetTitle>New download</SheetTitle>
          <SheetDescription className="truncate">{url}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4">
          {load.status === 'loading' && (
            <div className="space-y-3" aria-busy="true" aria-label="Loading video info">
              <Skeleton className="aspect-video w-full rounded-lg" />
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-1/2" />
              <p className="pt-2 text-[12px] text-muted-foreground">Getting video info from YouTube — this can take a few seconds.</p>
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
          {load.status === 'ready' && load.preview.kind === 'playlist' && (
            <EmptyState icon={ListVideo} title="Playlists are coming next" hint="This build downloads single videos. Playlist support is the next step." />
          )}
          {video && (
            <div className="space-y-5">
              <VideoPreview video={video} />
              <OptionsPanel options={options} onChange={setOptions} heights={video.heights} audioSizes={video.audioSizes} durationSec={video.durationSec} />
            </div>
          )}
        </div>

        <SheetFooter className="border-t">
          <Button disabled={!video || busy} onClick={download} className="w-full">
            <Download aria-hidden /> Download
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
