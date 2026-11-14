import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DownloadsPage } from '@/features/downloads/DownloadsPage'
import { PlaylistChoiceDialog } from '@/features/add-url/PlaylistChoiceDialog'
import { DropOverlay, useClipboardOffer, useLinkDrop } from '@/features/add-url/useLinkIntake'
import { PreviewSheet, type PreviewRequest } from '@/features/preview/PreviewSheet'
import { needsPlaylistChoice } from '@shared/url'
import { Sidebar, type Page } from '@/features/shell/Sidebar'
import { StatusBar } from '@/features/shell/StatusBar'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { useAppState } from '@/lib/store'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function useResolvedTheme(theme: 'system' | 'light' | 'dark' | undefined): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setSystemDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  const resolved = theme === 'dark' || (theme !== 'light' && systemDark) ? 'dark' : 'light'
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])
  return resolved
}

function App(): React.JSX.Element {
  const state = useAppState()
  const [page, setPage] = useState<Page>('downloads')
  const [preview, setPreview] = useState<PreviewRequest | null>(null)
  const [askChoice, setAskChoice] = useState<string | null>(null)
  const add = (url: string): void => (needsPlaylistChoice(url) ? setAskChoice(url) : setPreview({ url }))
  const theme = useResolvedTheme(state?.settings.theme)
  useClipboardOffer(state?.settings.watchClipboard ?? false, state?.jobs.map((j) => j.url) ?? [], add)
  const dragging = useLinkDrop(add)

  if (!state)
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 aria-label="Loading" className="size-5 animate-spin" />
      </div>
    )

  return (
    <TooltipProvider delayDuration={400}>
      <div className="flex h-full">
        <Sidebar page={page} onChange={setPage} activeCount={state.jobs.filter((j) => ACTIVE.has(j.status)).length} />
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-h-0 flex-1">
            {page === 'downloads' ? (
              <DownloadsPage state={state} onAdd={add} />
            ) : (
              <SettingsPage state={state} />
            )}
          </main>
          <StatusBar state={state} />
        </div>
      </div>
      <PlaylistChoiceDialog
        url={askChoice}
        onCancel={() => setAskChoice(null)}
        onChoose={(choice) => {
          setPreview({ url: askChoice!, choice })
          setAskChoice(null)
        }}
      />
      <PreviewSheet request={preview} settings={state.settings} onClose={() => setPreview(null)} />
      {dragging && <DropOverlay />}
      <Toaster theme={theme} position="bottom-right" offset={{ bottom: 52, right: 16 }} />
    </TooltipProvider>
  )
}

export default App
