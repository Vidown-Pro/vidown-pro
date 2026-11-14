import { ArrowDownToLine, ArrowUpToLine, CirclePlay, FolderOpen, MoreHorizontal, Pause, Play, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { Job, JobAction } from '@shared/types'
import { ProgressBar } from '@/components/ProgressBar'
import { StatusPill } from '@/components/StatusPill'
import { Thumbnail } from '@/components/Thumbnail'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatBytes, formatDuration, formatEta, optionsLabel, percent } from '@/lib/format'
import { cn, errorMessage } from '@/lib/utils'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function act(job: Job, a: JobAction): void {
  window.api.jobAction(job.id, a).catch((e) => toast.error(errorMessage(e)))
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }): React.JSX.Element {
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

function bytesLine(job: Job): string {
  const p = job.progress
  if (!p) return ''
  const total = p.total ? ` / ${p.totalIsEstimate ? '~' : ''}${formatBytes(p.total)}` : ''
  return `${formatBytes(p.downloaded)}${total}`
}

function detail(job: Job): { text: string; tone?: 'error' | 'muted' } {
  const p = job.progress
  switch (job.status) {
    case 'starting':
      return { text: p?.downloaded ? `${bytesLine(job)} · Connecting…` : 'Connecting to YouTube…' }
    case 'downloading':
    case 'pausing':
      return {
        text: [bytesLine(job), p?.speed !== undefined && `${formatBytes(p.speed)}/s`, formatEta(p?.eta), p?.stage].filter(Boolean).join(' · ')
      }
    case 'processing':
      return { text: `${p?.stage ?? 'Processing'}…` }
    case 'queued':
      return job.error ? { text: job.error.message, tone: 'muted' } : { text: 'Waiting for a free slot' }
    case 'paused':
      return { text: p?.downloaded ? `${bytesLine(job)} downloaded` : 'Not started yet' }
    case 'interrupted':
      return { text: job.resumeBytes ? `Can resume from ${formatBytes(job.resumeBytes)}` : 'Will restart from the beginning' }
    case 'failed':
      return { text: job.error?.message ?? 'Download failed.', tone: 'error' }
    case 'cancelled':
      return { text: 'Cancelled' }
    case 'completed':
      if (job.fileMissing) return { text: 'The file was moved or deleted', tone: 'error' }
      if (job.alreadyExisted) return { text: 'A file with this name was already there — kept it, nothing was overwritten' }
      return { text: job.filePath ? `Saved as ${job.filePath.split(/[\\/]/).pop()}` : '' }
  }
}

function ErrorActions({ job }: { job: Job }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [updating, setUpdating] = useState(false)
  const update = async (): Promise<void> => {
    setUpdating(true)
    try {
      const r = await window.api.updateYtDlp()
      if (r.ok) {
        toast.success(`yt-dlp ${r.version} — retrying`)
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
        <Button variant="link" size="xs" className="h-auto shrink-0 p-0" disabled={updating} onClick={update}>
          {updating ? 'Updating…' : 'Update yt-dlp'}
        </Button>
      )}
      <Button variant="link" size="xs" className="h-auto shrink-0 p-0 text-muted-foreground" onClick={() => setOpen(true)}>
        Details
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Why it failed</DialogTitle>
            <DialogDescription>{job.error?.message}</DialogDescription>
          </DialogHeader>
          <pre className="selectable max-h-80 overflow-auto rounded-md bg-muted p-3 text-[11px] leading-relaxed whitespace-pre-wrap">
            {job.error?.details || 'No extra details.'}
          </pre>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function JobRow({ job }: { job: Job }): React.JSX.Element {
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
  const meta = [job.uploader, optionsLabel(job.options), job.durationSec !== undefined && formatDuration(job.durationSec)].filter(Boolean)
  const movable = job.status === 'queued' || job.status === 'paused' || job.status === 'interrupted'

  return (
    <li className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-muted/50">
      <Thumbnail src={job.thumbnail} className="w-24" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-2">
          <p className="truncate text-[13px] font-medium" title={job.title}>
            {job.title}
          </p>
          <StatusPill job={job} />
        </div>
        <p className="truncate text-[12px] text-muted-foreground">{meta.join(' · ')}</p>
        {job.status !== 'completed' && job.status !== 'cancelled' && (
          <ProgressBar value={job.status === 'starting' && !job.progress ? undefined : (pct ?? (active ? undefined : 0))} tone={tone} label={`${job.title} progress`} />
        )}
        <div className="flex min-w-0 items-center gap-2">
          <p
            className={cn('truncate text-[12px] tabular-nums', d.tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}
            title={d.text}
          >
            {d.text}
            {job.restartedFromZero && <span className="text-warning"> · Couldn&apos;t resume — restarted</span>}
          </p>
          {job.status === 'failed' && job.error && <ErrorActions job={job} />}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {(active || job.status === 'queued') && job.status !== 'pausing' && (
          <IconAction label="Pause" onClick={() => act(job, 'pause')}>
            <Pause />
          </IconAction>
        )}
        {(job.status === 'paused' || job.status === 'interrupted') && (
          <IconAction label="Resume" onClick={() => act(job, 'resume')}>
            <Play />
          </IconAction>
        )}
        {(job.status === 'failed' || job.status === 'cancelled') && (
          <IconAction label="Retry" onClick={() => act(job, 'retry')}>
            <RotateCcw />
          </IconAction>
        )}
        {job.status === 'completed' && !job.fileMissing && (
          <>
            <IconAction label="Open" onClick={() => act(job, 'open')}>
              <CirclePlay />
            </IconAction>
            <IconAction label="Show in folder" onClick={() => act(job, 'showInFolder')}>
              <FolderOpen />
            </IconAction>
            {job.alreadyExisted && (
              <IconAction
                label="Replace with a fresh download"
                onClick={() => confirm(`Download “${job.title}” again and overwrite the existing file?`) && act(job, 'replace')}
              >
                <RefreshCw />
              </IconAction>
            )}
          </>
        )}
        {(active || job.status === 'queued' || job.status === 'paused' || job.status === 'interrupted') && job.status !== 'pausing' && (
          <IconAction label="Cancel" onClick={() => act(job, 'cancel')}>
            <X />
          </IconAction>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!movable} onSelect={() => act(job, 'moveTop')}>
              <ArrowUpToLine /> Move to top
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!movable} onSelect={() => act(job, 'moveBottom')}>
              <ArrowDownToLine /> Move to bottom
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={active} onSelect={() => act(job, 'remove')}>
              <Trash2 /> Remove from list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}
