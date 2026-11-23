import { Link2 } from 'lucide-react'
import i18n from '@/i18n'

/** Shown over the window while a link is dragged onto it. */
export function DropOverlay(): React.JSX.Element {
  return (
    <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[1px]">
      <div className="flex items-center gap-2 rounded-lg bg-background px-4 py-2.5 text-[13px] font-medium shadow-sm">
        <Link2 aria-hidden className="size-4 text-primary" />
        {i18n.t('intake.dropHere')}
      </div>
    </div>
  )
}
