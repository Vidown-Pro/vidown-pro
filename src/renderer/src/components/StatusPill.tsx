import type { Job } from '@shared/types'
import i18n, { stageText } from '@/i18n'
import { cn } from '@/lib/utils'

type Look = 'primary' | 'warning' | 'success' | 'destructive' | 'muted'

function statusLook(job: Job): { label: string; look: Look } {
  const t = i18n.t
  switch (job.status) {
    case 'queued':
      return job.retryAt
        ? { label: t('pill.waitingRetry'), look: 'warning' }
        : { label: t('pill.queued'), look: 'muted' }
    case 'starting':
      return { label: t('pill.starting'), look: 'primary' }
    case 'downloading':
      return { label: t('pill.downloading'), look: 'primary' }
    case 'processing':
      return {
        label: job.progress?.stage ? stageText(job.progress.stage) : t('pill.processing'),
        look: 'primary'
      }
    case 'pausing':
      return { label: t('pill.pausing'), look: 'muted' }
    case 'paused':
      return { label: t('pill.paused'), look: 'warning' }
    case 'interrupted':
      return { label: t('pill.interrupted'), look: 'warning' }
    case 'completed':
      if (job.fileMissing) return { label: t('pill.fileMissing'), look: 'destructive' }
      return {
        label: job.alreadyExisted ? t('pill.alreadyExisted') : t('pill.completed'),
        look: 'success'
      }
    case 'failed':
      return { label: t('pill.failed'), look: 'destructive' }
    case 'cancelled':
      return { label: t('pill.cancelled'), look: 'muted' }
  }
}

const LOOK: Record<Look, string> = {
  primary: 'bg-primary/10 text-primary',
  warning: 'bg-warning/15 text-warning',
  success: 'bg-success/12 text-success',
  destructive: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground'
}

export function StatusPill({ job }: { job: Job }): React.JSX.Element {
  const { label, look } = statusLook(job)
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap',
        LOOK[look]
      )}
    >
      {label}
    </span>
  )
}
