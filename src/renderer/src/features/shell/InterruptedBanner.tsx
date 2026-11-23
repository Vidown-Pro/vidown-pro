import { useState } from 'react'
import { RotateCcw, TriangleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppState } from '@shared/types'
import { Button } from '@/components/ui/button'

/** Shown after a crash, power loss or quit-with-downloads: they're waiting to be resumed, and the queue waits for an answer. */
export function InterruptedBanner({ state }: { state: AppState }): React.JSX.Element | null {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = useState(false)
  const waiting = state.jobs.filter((j) => j.status === 'interrupted').length
  const queued = state.jobs.some((j) => j.status === 'queued')
  if (dismissed || !state.status.interruptedOnStartup || !waiting) return null
  return (
    <div
      role="status"
      className="mx-3 mt-2 flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[13px]"
    >
      <TriangleAlert aria-hidden className="size-4 shrink-0 text-warning" />
      <span className="flex-1">
        {t('banner.interrupted', { count: waiting })}
        {queued && ` ${t('banner.queueWaits')}`}
      </span>
      <Button size="sm" onClick={() => window.api.bulkAction('resumeInterrupted')}>
        <RotateCcw aria-hidden /> {t('banner.resumeAll')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setDismissed(true)
          void window.api.bulkAction('keepInterrupted')
        }}
      >
        <X aria-hidden /> {t('banner.dismiss')}
      </Button>
    </div>
  )
}
