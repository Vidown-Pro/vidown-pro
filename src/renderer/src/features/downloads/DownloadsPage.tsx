import { useState } from 'react'
import { Link2, SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AppState } from '@shared/types'
import { EmptyState } from '@/components/EmptyState'
import { filterJobs, type Filter } from '@/lib/filter'
import { buildRows } from '@/lib/groups'
import { UrlBar } from '../add-url/UrlBar'
import { InterruptedBanner } from '../shell/InterruptedBanner'
import { FilterBar } from './FilterBar'
import { GroupRow } from './GroupRow'
import { JobRow } from './JobRow'

export function DownloadsPage({
  state,
  onAdd
}: {
  state: AppState
  onAdd: (url: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  // "All" with no search keeps playlists grouped; any filter or search lists matching videos individually
  const grouped = filter === 'all' && !query.trim()
  const rows = grouped
    ? buildRows(state.jobs, state.groups)
    : buildRows(filterJobs(state.jobs, filter, query), [])

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-5 pt-5 pb-4">
        <h1 className="mb-3 text-lg font-semibold tracking-tight">{t('downloads.title')}</h1>
        <UrlBar onSubmit={onAdd} />
      </header>
      <InterruptedBanner state={state} />
      {state.jobs.length > 0 && (
        <FilterBar
          jobs={state.jobs}
          filter={filter}
          onFilter={setFilter}
          query={query}
          onQuery={setQuery}
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {rows.length ? (
          <ul className="space-y-0.5" aria-label={t('downloads.title')}>
            {rows.map((r) =>
              r.kind === 'job' ? (
                <JobRow key={r.job.id} job={r.job} />
              ) : (
                <GroupRow key={r.group.id} group={r.group} jobs={r.jobs} />
              )
            )}
          </ul>
        ) : state.jobs.length ? (
          <EmptyState
            icon={SearchX}
            title={t('downloads.nothingTitle')}
            hint={
              query ? t('downloads.noMatch', { query: query.trim() }) : t('downloads.nothingHint')
            }
          />
        ) : (
          <EmptyState
            icon={Link2}
            title={t('downloads.emptyTitle')}
            hint={t('downloads.emptyHint')}
          />
        )}
      </div>
    </div>
  )
}
