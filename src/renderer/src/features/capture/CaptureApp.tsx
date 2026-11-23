import { useEffect, useState } from 'react'
import { AlertCircle, Download, Globe, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CaptureDecision, CaptureInfo } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FileDetails } from '@/features/files/FileDetails'
import { useAppLanguage } from '@/i18n'
import { useAppState } from '@/lib/store'
import { useResolvedTheme } from '@/lib/theme'
import { errorMessage } from '@/lib/utils'
import logo from '@/assets/logo.png'

/** The popup for one browser download (the "#capture/<id>" view of the same renderer). */
export function CaptureApp({ id }: { id: string }): React.JSX.Element {
  const { t } = useTranslation()
  const state = useAppState()
  useResolvedTheme(state?.settings.theme)
  useAppLanguage(state?.settings.language)
  const [info, setInfo] = useState<CaptureInfo | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    window.api.captureInfo(id).then(
      (i) => {
        if (!i) return window.close() // already decided (e.g. a reload)
        setInfo(i)
        setName(i.probe.name)
        setFolder(i.folder)
      },
      (e) => setError(errorMessage(e))
    )
  }, [id])

  const decide = async (d: CaptureDecision): Promise<void> => {
    setBusy(true)
    try {
      await window.api.captureDecide(id, d) // main closes this window
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') void window.api.captureDecide(id, { action: 'cancel' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id])

  // the app can't fetch it on its own (an error, or a login page instead of the file): only the browser can
  const blocked = !!info && (!!info.probe.error || info.probe.isPage)

  return (
    <div className="flex h-full flex-col overflow-hidden border bg-background">
      {/* the header is the drag handle (the window has no frame); its button opts out */}
      <header className="flex h-10 shrink-0 items-center gap-2 border-b px-3 [-webkit-app-region:drag]">
        <img src={logo} alt="" draggable={false} className="size-5" />
        <span className="text-[13px] font-semibold">{t('capture.title')}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ms-auto [-webkit-app-region:no-drag]"
          aria-label={t('capture.close')}
          disabled={busy}
          onClick={() => void decide({ action: 'cancel' })}
        >
          <X />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden p-4">
        {info ? (
          <FileDetails
            probe={info.probe}
            name={name}
            onName={setName}
            folder={folder}
            onFolder={setFolder}
            problem={blocked ? t('capture.browserOnly') : undefined}
          />
        ) : (
          <div className="space-y-3" aria-busy="true" aria-label={t('file.checking')}>
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 flex items-start gap-1.5 text-[12px] text-destructive">
            <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {error}
          </p>
        )}
      </div>

      <footer className="flex shrink-0 justify-end gap-2 border-t px-4 py-3">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void decide({ action: 'browser' })}
        >
          <Globe aria-hidden /> {t('capture.useBrowser')}
        </Button>
        <Button
          disabled={!info || blocked || busy || !name.trim()}
          onClick={() => void decide({ action: 'download', name: name.trim(), outDir: folder })}
        >
          <Download aria-hidden /> {t('file.download')}
        </Button>
      </footer>
    </div>
  )
}
