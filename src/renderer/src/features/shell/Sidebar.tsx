import { Download, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Page = 'downloads' | 'settings'

const ITEMS: { page: Page; label: string; icon: typeof Download }[] = [
  { page: 'downloads', label: 'Downloads', icon: Download },
  { page: 'settings', label: 'Settings', icon: Settings }
]

export function Sidebar({ page, onChange, activeCount }: { page: Page; onChange: (p: Page) => void; activeCount: number }): React.JSX.Element {
  return (
    <nav aria-label="Main" className="flex w-52 shrink-0 flex-col gap-1 border-r bg-sidebar p-3">
      <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
        <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Download aria-hidden className="size-4" strokeWidth={2.5} />
        </div>
        <span className="text-[15px] font-semibold tracking-tight">YT Downloader</span>
      </div>
      {ITEMS.map(({ page: p, label, icon: Icon }) => (
        <button
          key={p}
          type="button"
          onClick={() => onChange(p)}
          aria-current={page === p ? 'page' : undefined}
          className={cn(
            'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium transition-colors duration-150',
            'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            page === p ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          )}
        >
          <Icon aria-hidden className="size-4" />
          <span className="flex-1">{label}</span>
          {p === 'downloads' && activeCount > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-[11px] leading-[18px] text-primary-foreground tabular-nums">{activeCount}</span>
          )}
        </button>
      ))}
    </nav>
  )
}
