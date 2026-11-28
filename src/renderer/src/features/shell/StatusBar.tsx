import { ArrowDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppState } from '@shared/types'
import { formatBytes, ltr } from '@/lib/format'
import { cn } from '@/lib/utils'

const ACTIVE = new Set(['starting', 'downloading', 'processing', 'pausing'])

export function StatusBar({ state }: { state: AppState }): React.JSX.Element {
  const { t } = useTranslation()
  const active = state.jobs.filter((j) => ACTIVE.has(j.status))
  const queued = state.jobs.filter((j) => j.status === 'queued').length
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
      <span className="ms-auto tabular-nums">
        {t('status.today', { size: ltr(formatBytes(state.status.usage?.today ?? 0)) })}
      </span>
    </footer>
  )
}
