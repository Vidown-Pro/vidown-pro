import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AppState } from '@shared/types'
import { Button } from '@/components/ui/button'
import { saveSettings } from '@/lib/store'
import { errorMessage } from '@/lib/utils'

/** Says why waiting downloads aren't starting (schedule or metered connection), and offers to start. */
export function HoldBanner({ state }: { state: AppState }): React.JSX.Element | null {
  const { t } = useTranslation()
  const hold = state.status.hold
  if (!hold || !state.jobs.some((j) => j.status === 'queued')) return null
  const off = hold === 'schedule' ? { scheduleEnabled: false } : { pauseOnMetered: false }
  return (
    <div
      role="status"
      className="mx-3 mt-2 flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[13px]"
    >
      <Clock aria-hidden className="size-4 shrink-0 text-warning" />
      <span className="flex-1">
        {hold === 'schedule'
          ? t('banner.waitSchedule', { time: state.settings.scheduleFrom })
          : t('banner.waitMetered')}
      </span>
      <Button
        size="sm"
        onClick={() => saveSettings(off).catch((e) => toast.error(errorMessage(e)))}
      >
        {hold === 'schedule' ? t('banner.scheduleOff') : t('banner.meteredOff')}
      </Button>
    </div>
  )
}
