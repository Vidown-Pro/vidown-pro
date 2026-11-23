import { useState } from 'react'
import {
  ChevronRight,
  ListVideo,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Group, GroupAction, Job } from '@shared/types'
import { ProgressBar } from '@/components/ProgressBar'
import { Thumbnail } from '@/components/Thumbnail'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import i18n from '@/i18n'
import { groupProgress } from '@/lib/groups'
import { cn, errorMessage } from '@/lib/utils'
import { JobRow } from './JobRow'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function act(group: Group, a: GroupAction): void {
  window.api.groupAction(group.id, a).catch((e) => toast.error(errorMessage(e)))
}

async function checkForNew(group: Group): Promise<void> {
  const id = toast.loading(i18n.t('group.checking'))
  try {
    const { added } = await window.api.checkPlaylist(group.id)
    if (added) toast.success(i18n.t('group.added', { count: added }), { id })
    else toast.info(i18n.t('group.noNew'), { id })
  } catch (e) {
    toast.error(errorMessage(e), { id })
  }
}

function Action({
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

export function GroupRow({ group, jobs }: { group: Group; jobs: Job[] }): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const p = groupProgress(jobs)
  const queued = jobs.filter((j) => j.status === 'queued').length
  const paused = jobs.filter((j) => j.status === 'paused' || j.status === 'interrupted').length
  const anyActive = jobs.some((j) => ACTIVE.has(j.status))
  const allDone = p.done === p.total
  const summary = [
    t('group.done', { done: p.done, total: p.total }),
    p.active && t('group.downloading', { count: p.active }),
    queued && t('group.queued', { count: queued }),
    paused && t('group.paused', { count: paused }),
    p.failed && t('group.failed', { count: p.failed })
  ].filter(Boolean)
  const tone = allDone
    ? 'done'
    : p.active
      ? 'active'
      : paused
        ? 'paused'
        : p.failed && !queued
          ? 'failed'
          : 'idle'

  return (
    <li className="rounded-lg">
      <div className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-muted/50">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? t('group.collapse') : t('group.expand')}
          onClick={() => setOpen((o) => !o)}
          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-4 transition-transform duration-150',
              open ? 'rotate-90' : 'rtl:rotate-180'
            )}
          />
        </button>
        <div className="relative">
          <Thumbnail src={group.thumbnail ?? jobs[0]?.thumbnail} className="w-24" />
          <span className="absolute end-1 bottom-1 flex items-center gap-0.5 rounded bg-black/70 px-1 text-[10px] text-white">
            <ListVideo aria-hidden className="size-3" />
            {p.total}
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-[13px] font-medium" title={group.title} dir="auto">
            {group.title}
          </p>
          <p className="truncate text-[12px] text-muted-foreground">
            {[group.uploader, t('group.playlist')].filter(Boolean).join(' · ')}
          </p>
          <ProgressBar
            value={p.percent}
            tone={tone}
            label={t('job.progress', { title: group.title })}
          />
          <p className="truncate text-[12px] text-muted-foreground tabular-nums">
            {summary.join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {(anyActive || queued > 0) && (
            <Action label={t('group.pause')} onClick={() => act(group, 'pause')}>
              <Pause />
            </Action>
          )}
          {paused > 0 && (
            <Action label={t('group.resume')} onClick={() => act(group, 'resume')}>
              <Play className="rtl:-scale-x-100" />
            </Action>
          )}
          {p.failed > 0 && (
            <Action label={t('group.retryFailed')} onClick={() => act(group, 'retry')}>
              <RotateCcw />
            </Action>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('group.more')}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void checkForNew(group)}>
                <RefreshCw /> {t('group.checkNew')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={allDone} onSelect={() => act(group, 'cancel')}>
                <X /> {t('group.cancelRemaining')}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                disabled={anyActive}
                onSelect={() => act(group, 'remove')}
              >
                <Trash2 /> {t('group.remove')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {open && (
        <ul
          className="ms-9 space-y-0.5 border-s ps-2"
          aria-label={t('group.videos', { title: group.title })}
        >
          {jobs.map((j) => (
            <JobRow key={j.id} job={j} />
          ))}
        </ul>
      )}
    </li>
  )
}
