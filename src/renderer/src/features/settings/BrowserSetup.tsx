import { useState } from 'react'
import { Check, Copy, FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { errorMessage } from '@/lib/utils'

type Browser = 'chrome' | 'edge'
const PAGE: Record<Browser, string> = { chrome: 'chrome://extensions', edge: 'edge://extensions' }

/** Opens the extension folder and walks through loading it unpacked (free; no store needed). */
export function BrowserSetupButtons(): React.JSX.Element {
  const { t } = useTranslation()
  const [browser, setBrowser] = useState<Browser | null>(null)
  const [folder, setFolder] = useState('')
  const [copied, setCopied] = useState(false)

  const openFolder = async (): Promise<void> => {
    try {
      setFolder(await window.api.openExtensionFolder())
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const start = (b: Browser): void => {
    setBrowser(b)
    setCopied(false)
    void openFolder()
  }
  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(PAGE[browser!])
    setCopied(true)
  }
  const name = browser === 'edge' ? 'Edge' : 'Chrome'

  return (
    <>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => start('chrome')}>
          {t('browser.setUp', { browser: 'Chrome' })}
        </Button>
        <Button variant="outline" size="sm" onClick={() => start('edge')}>
          {t('browser.setUp', { browser: 'Edge' })}
        </Button>
      </div>
      <Dialog open={!!browser} onOpenChange={(open) => !open && setBrowser(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('browser.setupTitle', { browser: name })}</DialogTitle>
            <DialogDescription>{t('browser.setupIntro')}</DialogDescription>
          </DialogHeader>
          <ol className="min-w-0 list-decimal space-y-3 ps-5 text-[13px] marker:text-muted-foreground">
            <li className="space-y-1.5">
              <p>{t('browser.step1', { browser: name })}</p>
              <div className="flex items-center gap-2">
                <code className="rounded bg-muted px-2 py-1 text-[12px]" dir="ltr">
                  {browser && PAGE[browser]}
                </code>
                <Button variant="ghost" size="xs" onClick={() => void copy()}>
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}{' '}
                  {copied ? t('browser.copied') : t('browser.copy')}
                </Button>
              </div>
            </li>
            <li>{browser === 'edge' ? t('browser.step2Edge') : t('browser.step2Chrome')}</li>
            <li className="min-w-0 space-y-1.5">
              <p>{t('browser.step3')}</p>
              <div className="flex min-w-0 items-center gap-2">
                <p
                  className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-[12px]"
                  dir="ltr"
                  title={folder}
                >
                  {folder}
                </p>
                <Button variant="outline" size="sm" onClick={() => void openFolder()}>
                  <FolderOpen aria-hidden /> {t('browser.openFolder')}
                </Button>
              </div>
            </li>
            <li>{t('browser.step4')}</li>
          </ol>
          <p className="text-[12px] text-muted-foreground">
            {t('browser.warningNote', { browser: name })}
          </p>
        </DialogContent>
      </Dialog>
    </>
  )
}
