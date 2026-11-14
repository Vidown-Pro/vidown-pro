import type { Job } from '@shared/types'
import { cn } from '@/lib/utils'

type Look = 'primary' | 'warning' | 'success' | 'destructive' | 'muted'

export function statusLook(job: Job): { label: string; look: Look } {
  switch (job.status) {
    case 'queued':
      return job.retryAt ? { label: 'Waiting to retry', look: 'warning' } : { label: 'Queued', look: 'muted' }
    case 'starting':
      return { label: 'Starting…', look: 'primary' }
    case 'downloading':
      return { label: 'Downloading', look: 'primary' }
    case 'processing':
      return { label: job.progress?.stage ?? 'Processing', look: 'primary' }
    case 'pausing':
      return { label: 'Pausing…', look: 'muted' }
    case 'paused':
      return { label: 'Paused', look: 'warning' }
    case 'interrupted':
      return { label: 'Interrupted', look: 'warning' }
    case 'completed':
      if (job.fileMissing) return { label: 'File missing', look: 'destructive' }
      return { label: job.alreadyExisted ? 'Already existed' : 'Completed', look: 'success' }
    case 'failed':
      return { label: 'Failed', look: 'destructive' }
    case 'cancelled':
      return { label: 'Cancelled', look: 'muted' }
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
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap', LOOK[look])}>
      {label}
    </span>
  )
}
