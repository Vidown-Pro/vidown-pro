import { Download, History, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import logo from '@/assets/logo.png'
import { cn } from '@/lib/utils'

export type Page = 'downloads' | 'history' | 'settings'

const ITEMS: { page: Page; label: `nav.${Page}`; icon: typeof Download }[] = [
  { page: 'downloads', label: 'nav.downloads', icon: Download },
  { page: 'history', label: 'nav.history', icon: History },
  { page: 'settings', label: 'nav.settings', icon: Settings }
]

export function Sidebar({
  page,
  onChange,
  activeCount
}: {
  page: Page
  onChange: (p: Page) => void
  activeCount: number
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <nav
      aria-label={t('nav.main')}
      className="flex w-52 shrink-0 flex-col gap-1 border-e bg-sidebar p-3"
    >
      <div className="mb-4 flex items-center gap-2.5 px-1.5 pt-1">
        <img src={logo} alt="" draggable={false} className="size-8" />
        <span className="text-[15px] font-semibold tracking-tight">{t('app.name')}</span>
      </div>
      {ITEMS.map(({ page: p, label, icon: Icon }) => (
        <button
          key={p}
          type="button"
          onClick={() => onChange(p)}
          aria-current={page === p ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-start text-[13px] font-medium transition-colors duration-150',
            'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            page === p
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="flex-1">{t(label)}</span>
          {p === 'downloads' && activeCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4.5 text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}
