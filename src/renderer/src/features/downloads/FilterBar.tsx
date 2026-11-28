import { Search } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import type { Job } from '@shared/types'
import { Input } from '@/components/ui/input'
import { filterCounts, type Filter } from '@/lib/filter'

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
    // wraps in a narrow window (or with long translated labels) instead of squeezing the search box
    <div className="flex flex-wrap items-center gap-2 px-5 pt-3">
      <Tabs.Root value={filter} onValueChange={(v) => onFilter(v as Filter)}>
        <Tabs.List aria-label={t('filter.label')} className="flex gap-0.5">
          {TABS.map((id) => (
            <Tabs.Trigger
              key={id}
              value={id}
              // the list below is not a panel per tab
              aria-controls={undefined}
              className="flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=active]:bg-accent data-[state=active]:text-accent-foreground"
            >
              {t(`filter.${id}`)}
              {counts[id] > 0 && (
                <span className="text-[11px] opacity-70 tabular-nums">{counts[id]}</span>
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs.Root>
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
