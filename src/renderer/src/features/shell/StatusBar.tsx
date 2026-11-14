import { ArrowDown, Pause, PictureInPicture2, Play } from 'lucide-react'
import type { AppState } from '@shared/types'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

export function StatusBar({ state }: { state: AppState }): React.JSX.Element {
  const active = state.jobs.filter((j) => ACTIVE.has(j.status))
  const queued = state.jobs.filter((j) => j.status === 'queued').length
  const resumable = state.jobs.some((j) => j.status === 'paused' || j.status === 'interrupted')
  const speed = active.reduce((sum, j) => sum + (j.progress?.speed ?? 0), 0)
  const online = state.status.online

  return (
    <footer className="flex h-10 shrink-0 items-center gap-4 border-t bg-background px-4 text-[12px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className={cn('size-2 rounded-full', online ? 'bg-success' : 'bg-destructive')} />
        {online ? 'Online' : 'Offline — downloads wait for the connection'}
      </span>
      <span className="flex items-center gap-1 tabular-nums">
        <ArrowDown aria-hidden className="size-3.5" />
        {formatBytes(speed)}/s
      </span>
      <span className="tabular-nums">
        {active.length} active · {queued} queued
      </span>
      <div className="ml-auto flex gap-1">
        <Button variant="ghost" size="xs" onClick={() => window.api.windowAction('toggleMini')}>
          <PictureInPicture2 aria-hidden /> Mini window
        </Button>
        <Button variant="ghost" size="xs" disabled={!active.length && !queued} onClick={() => window.api.bulkAction('pauseAll')}>
          <Pause aria-hidden /> Pause all
        </Button>
        <Button variant="ghost" size="xs" disabled={!resumable} onClick={() => window.api.bulkAction('resumeAll')}>
          <Play aria-hidden /> Resume all
        </Button>
      </div>
    </footer>
  )
}
