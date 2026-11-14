import { RotateCcw, Search } from 'lucide-react'
import type { Job } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { filterCounts, type Filter } from '@/lib/filter'
import { cn } from '@/lib/utils'

const TABS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'queued', label: 'Queued' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
  { id: 'failed', label: 'Failed' }
]

interface Props {
  jobs: Job[]
  filter: Filter
  onFilter: (f: Filter) => void
  query: string
  onQuery: (q: string) => void
}

export function FilterBar({ jobs, filter, onFilter, query, onQuery }: Props): React.JSX.Element {
  const counts = filterCounts(jobs)
  return (
    <div className="flex items-center gap-2 px-5 pt-3">
      <div role="tablist" aria-label="Filter downloads" className="flex gap-0.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => onFilter(t.id)}
            className={cn(
              'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              filter === t.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {t.label}
            {counts[t.id] > 0 && <span className="text-[11px] opacity-70 tabular-nums">{counts[t.id]}</span>}
          </button>
        ))}
      </div>
      {filter === 'failed' && counts.failed > 0 && (
        <Button variant="ghost" size="xs" onClick={() => window.api.bulkAction('retryFailed')}>
          <RotateCcw aria-hidden /> Retry all failed
        </Button>
      )}
      <div className="relative ml-auto w-56">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Search downloads" placeholder="Search title or channel" value={query} onChange={(e) => onQuery(e.target.value)} className="h-8 pl-8 text-[13px]" />
      </div>
    </div>
  )
}
