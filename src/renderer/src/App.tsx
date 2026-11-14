import { useEffect, useState } from 'react'
import { Loader2, Settings as SettingsIcon } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DownloadsPage } from '@/features/downloads/DownloadsPage'
import { PlaylistChoiceDialog } from '@/features/add-url/PlaylistChoiceDialog'
import { PreviewSheet, type PreviewRequest } from '@/features/preview/PreviewSheet'
import { needsPlaylistChoice } from '@shared/url'
import { Sidebar, type Page } from '@/features/shell/Sidebar'
import { StatusBar } from '@/features/shell/StatusBar'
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
              <EmptyState icon={SettingsIcon} title="Settings" hint="Settings arrive in a later step." />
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
      <Toaster theme={theme} position="bottom-right" />
    </TooltipProvider>
  )
}

export default App
