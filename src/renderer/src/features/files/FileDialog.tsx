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

/** Adds a file link from the URL bar, a drop or the clipboard. A web page goes to the video preview instead. */
export function FileDialog({
  url,
  settings,
  onClose,
  onPage
}: {
  url: string | null
  settings: Settings
  onClose: () => void
  onPage: (url: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [probe, setProbe] = useState<FileProbe | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState(settings.fileDownloadDir)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!url) return
    let live = true
    setProbe(null)
    setFolder(settings.fileDownloadDir)
    window.api
      .probeFile(url)
      .then((p) => {
        if (!live) return
        if (p.isPage) return onPage(url) // not a file: maybe a video page yt-dlp knows
        setProbe(p)
        setName(p.name)
      })
      .catch((e) => {
        if (live) toast.error(errorMessage(e))
        onClose()
      })
    return () => {
      live = false
    }
    // only a new link starts a new probe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  const download = async (): Promise<void> => {
    if (!url) return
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
    <Dialog open={!!url} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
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
      </DialogContent>
    </Dialog>
  )
}
