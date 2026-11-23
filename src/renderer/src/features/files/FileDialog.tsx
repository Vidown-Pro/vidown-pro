import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { FileProbe, Settings } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/utils'
import { FileDetails } from './FileDetails'

interface Props {
  url: string | null
  settings: Settings
  onClose: () => void
  onPage: (url: string) => void
}

/** Adds a file link from the URL bar, a drop or the clipboard. A web page goes to the video preview instead. */
export function FileDialog(props: Props): React.JSX.Element {
  return (
    <Dialog open={!!props.url} onOpenChange={(open) => !open && props.onClose()}>
      {/* keyed by link: a new link starts with fresh state */}
      <DialogContent className="sm:max-w-md">{props.url && <FileDialogBody key={props.url} {...props} url={props.url} />}</DialogContent>
    </Dialog>
  )
}

function FileDialogBody({ url, settings, onClose, onPage }: Props & { url: string }): React.JSX.Element {
  const { t } = useTranslation()
  const [probe, setProbe] = useState<FileProbe | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState(settings.fileDownloadDir)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    window.api
      .probeFile(url)
      .then((p) => {
        if (!live) return
        if (p.isPage) return onPage(url) // not a file: maybe a video page yt-dlp knows
        setProbe(p)
        setName(p.name)
      })
      .catch((e) => {
        if (!live) return
        toast.error(errorMessage(e))
        onClose()
      })
    return () => {
      live = false
    }
    // the body is keyed by link, so this runs once per link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const download = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.addFile({ url, name: name.trim(), outDir: folder })
      toast.success(t('file.added'))
      if (r.duplicates) toast.info(t('file.duplicate'))
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('file.title')}</DialogTitle>
        <DialogDescription className="truncate" dir="ltr">
          {url}
        </DialogDescription>
      </DialogHeader>
      {probe ? (
        <FileDetails probe={probe} name={name} onName={setName} folder={folder} onFolder={setFolder} />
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
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('file.cancel')}
        </Button>
        <Button disabled={!probe || busy || !name.trim()} onClick={download}>
          <Download aria-hidden /> {t('file.download')}
        </Button>
      </DialogFooter>
    </>
  )
}
