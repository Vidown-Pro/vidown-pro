import { ArrowDown, Pause, PictureInPicture2, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppState } from '@shared/types'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

export function StatusBar({ state }: { state: AppState }): React.JSX.Element {
  const { t } = useTranslation()
  const active = state.jobs.filter((j) => ACTIVE.has(j.status))
  const queued = state.jobs.filter((j) => j.status === 'queued').length
  const resumable = state.jobs.some((j) => j.status === 'paused' || j.status === 'interrupted')
  const speed = active.reduce((sum, j) => sum + (j.progress?.speed ?? 0), 0)
  const online = state.status.online

  return (
    <footer className="flex h-10 shrink-0 items-center gap-4 border-t bg-background px-4 text-[12px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span
          aria-hidden
          className={cn('size-2 rounded-full', online ? 'bg-success' : 'bg-destructive')}
        />
        {online ? t('status.online') : t('status.offline')}
      </span>
      <span className="flex items-center gap-1 tabular-nums" dir="ltr">
        <ArrowDown aria-hidden className="size-3.5" />
        {formatBytes(speed)}/s
      </span>
      <span className="tabular-nums">{t('status.counts', { active: active.length, queued })}</span>
      <div className="ms-auto flex gap-1">
        <Button variant="ghost" size="xs" onClick={() => window.api.windowAction('toggleMini')}>
          <PictureInPicture2 aria-hidden /> {t('status.mini')}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!active.length && !queued}
          onClick={() => window.api.bulkAction('pauseAll')}
        >
          <Pause aria-hidden /> {t('status.pauseAll')}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!resumable}
          onClick={() => window.api.bulkAction('resumeAll')}
        >
          <Play aria-hidden className="rtl:-scale-x-100" /> {t('status.resumeAll')}
        </Button>
      </div>
    </footer>
  )
}
