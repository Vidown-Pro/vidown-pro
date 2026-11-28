import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Direction } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DownloadsPage } from '@/features/downloads/DownloadsPage'
import { PlaylistChoiceDialog } from '@/features/add-url/PlaylistChoiceDialog'
import { DropOverlay } from '@/features/add-url/DropOverlay'
import { useClipboardOffer, useLinkDrop } from '@/features/add-url/useLinkIntake'
import { PreviewSheet, type PreviewRequest } from '@/features/preview/PreviewSheet'
import { FileDialog } from '@/features/files/FileDialog'
import { isYouTubeUrl, needsPlaylistChoice } from '@shared/url'
import { Sidebar, type Page } from '@/features/shell/Sidebar'
import { StatusBar } from '@/features/shell/StatusBar'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { HistoryPage } from '@/features/history/HistoryPage'
import { useAppLanguage } from '@/i18n'
import { useAppState } from '@/lib/store'
import { useResolvedTheme } from '@/lib/theme'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function App(): React.JSX.Element {
  const { t } = useTranslation()
  const state = useAppState()
  const [page, setPage] = useState<Page>('downloads')
  const [preview, setPreview] = useState<PreviewRequest | null>(null)
  const [askChoice, setAskChoice] = useState<string | null>(null)
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  // YouTube links get the video preview; anything else is checked as a file first (a web page falls back to the preview)
  const add = (url: string): void => {
    if (!isYouTubeUrl(url)) setFileUrl(url)
    else if (needsPlaylistChoice(url)) setAskChoice(url)
    else setPreview({ url })
  }
  const theme = useResolvedTheme(state?.settings.theme)
  const dir = useAppLanguage(state?.settings.language)
  useClipboardOffer(
    state?.settings.watchClipboard ?? false,
    state?.jobs.map((j) => j.url) ?? [],
    add
  )
  const dragging = useLinkDrop(add)
  // a link from the browser's player button: always a video page, so no file check first
  useEffect(() => {
    const take = (): void => {
      void window.api.takeVideoLink().then((url) => {
        if (!url) return
        const ask = isYouTubeUrl(url) && needsPlaylistChoice(url)
        setFileUrl(null)
        setAskChoice(ask ? url : null)
        setPreview(ask ? null : { url })
      })
    }
    take() // sent before this window was ready
    return window.api.onVideoLink(take)
  }, [])

  if (!state)
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 aria-label={t('app.loading')} className="size-5 animate-spin" />
      </div>
    )

  return (
    // Radix menus, selects and tooltips position themselves for right-to-left too
    <Direction.Provider dir={dir}>
      <TooltipProvider delayDuration={400}>
        <div className="flex h-full">
          <Sidebar
            page={page}
            onChange={setPage}
            activeCount={state.jobs.filter((j) => ACTIVE.has(j.status)).length}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="min-h-0 flex-1">
              {page === 'downloads' ? (
                <DownloadsPage state={state} onAdd={add} />
              ) : page === 'history' ? (
                <HistoryPage state={state} onAdd={add} />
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
        <PreviewSheet
          request={preview}
          settings={state.settings}
          onClose={() => setPreview(null)}
        />
        <FileDialog
          url={fileUrl}
          settings={state.settings}
          onClose={() => setFileUrl(null)}
          onPage={(url) => {
            setFileUrl(null)
            setPreview({ url })
          }}
        />
        {dragging && <DropOverlay />}
        <Toaster
          theme={theme}
          dir={dir}
          position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'}
          offset={dir === 'rtl' ? { bottom: 52, left: 16 } : { bottom: 52, right: 16 }}
        />
      </TooltipProvider>
    </Direction.Provider>
  )
}

export default App
