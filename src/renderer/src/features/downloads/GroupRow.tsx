import { useState } from 'react'
import { ChevronRight, ListVideo, MoreHorizontal, Pause, Play, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Group, GroupAction, Job } from '@shared/types'
import { ProgressBar } from '@/components/ProgressBar'
import { Thumbnail } from '@/components/Thumbnail'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { groupProgress } from '@/lib/groups'
import { cn, errorMessage } from '@/lib/utils'
import { JobRow } from './JobRow'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

function act(group: Group, a: GroupAction): void {
  window.api.groupAction(group.id, a).catch((e) => toast.error(errorMessage(e)))
}

async function checkForNew(group: Group): Promise<void> {
  const id = toast.loading('Checking the playlist for new videos…')
  try {
    const { added } = await window.api.checkPlaylist(group.id)
    if (added) toast.success(added === 1 ? 'Added 1 new video' : `Added ${added} new videos`, { id })
    else toast.info('No new videos', { id })
  } catch (e) {
    toast.error(errorMessage(e), { id })
  }
}

function Action({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }): React.JSX.Element {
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
  const [open, setOpen] = useState(false)
  const p = groupProgress(jobs)
  const queued = jobs.filter((j) => j.status === 'queued').length
  const paused = jobs.filter((j) => j.status === 'paused' || j.status === 'interrupted').length
  const anyActive = jobs.some((j) => ACTIVE.has(j.status))
  const allDone = p.done === p.total
  const summary = [
    `${p.done}/${p.total} done`,
    p.active && `${p.active} downloading`,
    queued && `${queued} queued`,
    paused && `${paused} paused`,
    p.failed && `${p.failed} failed`
  ].filter(Boolean)
  const tone = allDone ? 'done' : p.active ? 'active' : paused ? 'paused' : p.failed && !queued ? 'failed' : 'idle'

  return (
    <li className="rounded-lg">
      <div className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150 hover:bg-muted/50">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? 'Collapse playlist' : 'Expand playlist'}
          onClick={() => setOpen((o) => !o)}
          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronRight aria-hidden className={cn('size-4 transition-transform duration-150', open && 'rotate-90')} />
        </button>
        <div className="relative">
          <Thumbnail src={group.thumbnail ?? jobs[0]?.thumbnail} className="w-24" />
          <span className="absolute right-1 bottom-1 flex items-center gap-0.5 rounded bg-black/70 px-1 text-[10px] text-white">
            <ListVideo aria-hidden className="size-3" />
            {p.total}
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-[13px] font-medium" title={group.title}>
            {group.title}
          </p>
          <p className="truncate text-[12px] text-muted-foreground">{[group.uploader, 'Playlist'].filter(Boolean).join(' · ')}</p>
          <ProgressBar value={p.percent} tone={tone} label={`${group.title} progress`} />
          <p className="truncate text-[12px] text-muted-foreground tabular-nums">{summary.join(' · ')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {(anyActive || queued > 0) && (
            <Action label="Pause playlist" onClick={() => act(group, 'pause')}>
              <Pause />
            </Action>
          )}
          {paused > 0 && (
            <Action label="Resume playlist" onClick={() => act(group, 'resume')}>
              <Play />
            </Action>
          )}
          {p.failed > 0 && (
            <Action label="Retry failed" onClick={() => act(group, 'retry')}>
              <RotateCcw />
            </Action>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More playlist actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void checkForNew(group)}>
                <RefreshCw /> Check for new videos
              </DropdownMenuItem>
              <DropdownMenuItem disabled={allDone} onSelect={() => act(group, 'cancel')}>
                <X /> Cancel remaining
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" disabled={anyActive} onSelect={() => act(group, 'remove')}>
                <Trash2 /> Remove from list
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {open && (
        <ul className="ml-9 space-y-0.5 border-l pl-2" aria-label={`${group.title} videos`}>
          {jobs.map((j) => (
            <JobRow key={j.id} job={j} />
          ))}
        </ul>
      )}
    </li>
  )
}
