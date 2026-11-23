import { AlertCircle, FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { FileProbe } from '@shared/types'
import { FileTypeIcon } from '@/components/FileIcon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatBytes, ltr } from '@/lib/format'

function host(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/** Name, size, source and "Save to" for one file: the body of both the add dialog and the browser popup. */
export function FileDetails({
  probe,
  name,
  onName,
  folder,
  onFolder,
  problem
}: {
  probe: FileProbe
  name: string
  onName: (n: string) => void
  folder: string
  onFolder: (f: string) => void
  /** replaces the default "couldn't read the details" line */
  problem?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const browse = async (): Promise<void> => {
    const dir = await window.api.chooseFolder()
    if (dir) onFolder(dir)
  }
  return (
    // min-w-0: a long folder path must truncate, not widen the dialog
    <div className="min-w-0 space-y-3">
      <div className="flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted">
          <FileTypeIcon name={name} className="size-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <Input
            aria-label={t('file.name')}
            value={name}
            onChange={(e) => onName(e.target.value)}
            className="h-8"
            dir="auto"
            spellCheck={false}
          />
          <p className="truncate text-[12px] text-muted-foreground">
            {[probe.size ? ltr(formatBytes(probe.size)) : t('file.unknownSize'), host(probe.url)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {!probe.resumable && !probe.error && !problem && (
        <p className="text-[12px] text-warning">{t('file.noResume')}</p>
      )}
      {(probe.error || problem) && (
        <p role="alert" className="flex items-start gap-1.5 text-[12px] text-destructive">
          <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />{' '}
          {problem ?? t('file.probeFailed')}
        </p>
      )}
      <div className="space-y-1">
        <p className="text-[12px] font-medium">{t('file.saveTo')}</p>
        <div className="flex items-center gap-2">
          <p
            className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-[12px]"
            dir="ltr"
            title={folder}
          >
            {folder}
          </p>
          <Button variant="outline" size="sm" onClick={browse}>
            <FolderOpen aria-hidden /> {t('file.browse')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Placeholder while the app asks the server about the file. */
export function FileDetailsSkeleton(): React.JSX.Element {
  const { t } = useTranslation()
  return (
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
  )
}
