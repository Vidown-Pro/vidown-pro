import {
  ArrowDownToLine,
  ArrowUpToLine,
  CirclePlay,
  FolderOpen,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Job, JobAction } from '@shared/types'
import { ProgressBar } from '@/components/ProgressBar'
import { StatusPill } from '@/components/StatusPill'
import { FileIcon } from '@/components/FileIcon'
import { Thumbnail } from '@/components/Thumbnail'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import i18n, { jobErrorText, stageText } from '@/i18n'
import { formatBytes, formatDuration, formatEta, ltr, optionsLabel, percent } from '@/lib/format'
import { cn, errorMessage } from '@/lib/utils'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function act(job: Job, a: JobAction): void {
  window.api.jobAction(job.id, a).catch((e) => toast.error(errorMessage(e)))
}

function IconAction({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function bytesLine(job: Job): string {
  const p = job.progress
  if (!p) return ''
  const total = p.total ? ` / ${p.totalIsEstimate ? '~' : ''}${formatBytes(p.total)}` : ''
  return ltr(`${formatBytes(p.downloaded)}${total}`)
}

function detail(job: Job): { text: string; tone?: 'error' | 'muted' } {
  const t = i18n.t
  const p = job.progress
  switch (job.status) {
    case 'starting':
      if (p?.downloaded) return { text: t('job.connectingWith', { bytes: bytesLine(job) }) }
      return { text: job.file ? t('job.connectingFile') : t('job.connecting') }
    case 'downloading':
    case 'pausing':
      return {
        text: [
          bytesLine(job),
          p?.speed !== undefined && ltr(`${formatBytes(p.speed)}/s`),
          formatEta(p?.eta),
          p?.stage && stageText(p.stage)
        ]
          .filter(Boolean)
          .join(' · ')
      }
    case 'processing':
      return { text: `${p?.stage ? stageText(p.stage) : t('pill.processing')}…` }
    case 'queued':
      return job.error
        ? { text: jobErrorText(job.error), tone: 'muted' }
        : { text: t('job.waitingSlot') }
    case 'paused':
      return {
        text: p?.downloaded ? t('job.downloaded', { bytes: bytesLine(job) }) : t('job.notStarted')
      }
    case 'interrupted':
      return {
        text: job.resumeBytes
          ? t('job.canResume', { size: ltr(formatBytes(job.resumeBytes)) })
          : t('job.willRestart')
      }
    case 'failed':
      return { text: job.error ? jobErrorText(job.error) : t('job.failed'), tone: 'error' }
    case 'cancelled':
      return { text: t('job.cancelled') }
    case 'completed':
      if (job.fileMissing) return { text: t('job.fileMissing'), tone: 'error' }
      if (job.alreadyExisted) return { text: t('job.alreadyExisted') }
      return {
        text: job.filePath ? t('job.savedAs', { name: job.filePath.split(/[\\/]/).pop() }) : ''
      }
  }
}

function ErrorActions({ job }: { job: Job }): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [updating, setUpdating] = useState(false)
  const update = async (): Promise<void> => {
    setUpdating(true)
    try {
      const r = await window.api.updateYtDlp()
      if (r.ok) {
        toast.success(t('job.updatedRetrying', { version: r.version }))
        act(job, 'retry')
      } else toast.error(r.message)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setUpdating(false)
    }
  }
  return (
    <>
      {job.error?.kind === 'outdated' && (
        <Button
          variant="link"
          size="xs"
          className="h-auto shrink-0 p-0"
          disabled={updating}
          onClick={update}
        >
          {updating ? t('job.updating') : t('job.updateYtDlp')}
        </Button>
      )}
      <Button
        variant="link"
        size="xs"
        className="h-auto shrink-0 p-0 text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        {t('job.details')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('job.whyFailed')}</DialogTitle>
            <DialogDescription>{job.error && jobErrorText(job.error)}</DialogDescription>
          </DialogHeader>
          <pre
            dir="ltr"
            className="selectable max-h-80 overflow-auto rounded-md bg-muted p-3 text-start text-[11px] leading-relaxed whitespace-pre-wrap"
          >
            {job.error?.details || t('job.noDetails')}
          </pre>
        </DialogContent>
      </Dialog>
    </>
  )
}

// memo: progress updates arrive every 250 ms and only the changed job is a new object
export const JobRow = memo(function JobRow({ job }: { job: Job }): React.JSX.Element {
  const { t } = useTranslation()
  const pct = percent(job.progress)
  const active = ACTIVE.has(job.status)
  const tone =
    job.status === 'completed'
      ? 'done'
      : job.status === 'failed'
        ? 'failed'
        : job.status === 'paused' || job.status === 'interrupted'
          ? 'paused'
          : active
            ? 'active'
            : 'idle'
  const d = detail(job)
  const meta = (
    job.file
      ? [
          hostOf(job.url),
          job.file.resumable
            ? t('file.connections', { count: job.file.connections })
            : t('file.oneConnection')
        ]
      : [
          job.uploader,
          optionsLabel(job.options),
          job.durationSec !== undefined && formatDuration(job.durationSec)
        ]
  ).filter(Boolean)
  const movable = job.status === 'queued' || job.status === 'paused' || job.status === 'interrupted'

  return (
    <li className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-muted/50">
      {job.file ? (
        <FileIcon name={job.file.name} className="w-24" />
      ) : (
        <Thumbnail src={job.thumbnail} className="w-24" />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-2">
          <p className="truncate text-[13px] font-medium" title={job.title} dir="auto">
            {job.title}
          </p>
          <StatusPill job={job} />
        </div>
        <p className="truncate text-[12px] text-muted-foreground">{meta.join(' · ')}</p>
        {job.status !== 'completed' && job.status !== 'cancelled' && (
          <ProgressBar
            value={
              job.status === 'starting' && !job.progress
                ? undefined
                : (pct ?? (active ? undefined : 0))
            }
            tone={tone}
            label={t('job.progress', { title: job.title })}
          />
        )}
        <div className="flex min-w-0 items-center gap-2">
          <p
            className={cn(
              'truncate text-[12px] tabular-nums',
              d.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'
            )}
            title={d.text}
          >
            {d.text}
            {job.restartedFromZero && <span className="text-warning"> · {t('job.restarted')}</span>}
          </p>
          {job.status === 'failed' && job.error && <ErrorActions job={job} />}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {(active || job.status === 'queued') && job.status !== 'pausing' && (
          <IconAction label={t('job.pause')} onClick={() => act(job, 'pause')}>
            <Pause />
          </IconAction>
        )}
        {(job.status === 'paused' || job.status === 'interrupted') && (
          <IconAction label={t('job.resume')} onClick={() => act(job, 'resume')}>
            <Play className="rtl:-scale-x-100" />
          </IconAction>
        )}
        {(job.status === 'failed' || job.status === 'cancelled') && (
          <IconAction label={t('job.retry')} onClick={() => act(job, 'retry')}>
            <RotateCcw />
          </IconAction>
        )}
        {job.status === 'completed' && !job.fileMissing && (
          <>
            <IconAction label={t('job.open')} onClick={() => act(job, 'open')}>
              <CirclePlay className="rtl:-scale-x-100" />
            </IconAction>
            <IconAction label={t('job.showInFolder')} onClick={() => act(job, 'showInFolder')}>
              <FolderOpen />
            </IconAction>
            {job.alreadyExisted && (
              <IconAction
                label={t('job.replace')}
                onClick={() =>
                  confirm(t('job.replaceConfirm', { title: job.title })) && act(job, 'replace')
                }
              >
                <RefreshCw />
              </IconAction>
            )}
          </>
        )}
        {(active ||
          job.status === 'queued' ||
          job.status === 'paused' ||
          job.status === 'interrupted') &&
          job.status !== 'pausing' && (
            <IconAction label={t('job.cancel')} onClick={() => act(job, 'cancel')}>
              <X />
            </IconAction>
          )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t('job.more')}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!movable} onSelect={() => act(job, 'moveTop')}>
              <ArrowUpToLine /> {t('job.moveTop')}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!movable} onSelect={() => act(job, 'moveBottom')}>
              <ArrowDownToLine /> {t('job.moveBottom')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={active}
              onSelect={() => act(job, 'remove')}
            >
              <Trash2 /> {t('job.remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
})
