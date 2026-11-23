import { RotateCcw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Job } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { filterCounts, type Filter } from '@/lib/filter'
import { cn } from '@/lib/utils'

const TABS: Filter[] = ['all', 'active', 'queued', 'paused', 'completed', 'failed']

interface Props {
  jobs: Job[]
  filter: Filter
  onFilter: (f: Filter) => void
  query: string
  onQuery: (q: string) => void
}

export function FilterBar({ jobs, filter, onFilter, query, onQuery }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const counts = filterCounts(jobs)
  return (
    <div className="flex items-center gap-2 px-5 pt-3">
      <div role="tablist" aria-label={t('filter.label')} className="flex gap-0.5">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => onFilter(id)}
            className={cn(
              'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              filter === id
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {t(`filter.${id}`)}
            {counts[id] > 0 && (
              <span className="text-[11px] opacity-70 tabular-nums">{counts[id]}</span>
            )}
          </button>
        ))}
      </div>
      {filter === 'failed' && counts.failed > 0 && (
        <Button variant="ghost" size="xs" onClick={() => window.api.bulkAction('retryFailed')}>
          <RotateCcw aria-hidden /> {t('filter.retryFailed')}
        </Button>
      )}
      <div className="relative ms-auto w-56">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          aria-label={t('filter.search')}
          placeholder={t('filter.searchPlaceholder')}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          className="h-8 ps-8 text-[13px]"
          dir="auto"
        />
      </div>
    </div>
  )
}
