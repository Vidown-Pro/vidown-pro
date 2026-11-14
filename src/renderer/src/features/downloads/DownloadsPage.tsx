import { Link2 } from 'lucide-react'
import type { AppState } from '@shared/types'
import { EmptyState } from '@/components/EmptyState'
import { buildRows } from '@/lib/groups'
import { UrlBar } from '../add-url/UrlBar'
import { InterruptedBanner } from '../shell/InterruptedBanner'
import { GroupRow } from './GroupRow'
import { JobRow } from './JobRow'

export function DownloadsPage({ state, onAdd }: { state: AppState; onAdd: (url: string) => void }): React.JSX.Element {
  const rows = buildRows(state.jobs, state.groups)
  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-5 pt-5 pb-4">
        <h1 className="mb-3 text-lg font-semibold tracking-tight">Downloads</h1>
        <UrlBar onSubmit={onAdd} />
      </header>
      <InterruptedBanner state={state} />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {rows.length ? (
          <ul className="space-y-0.5" aria-label="Downloads">
            {rows.map((r) => (r.kind === 'job' ? <JobRow key={r.job.id} job={r.job} /> : <GroupRow key={r.group.id} group={r.group} jobs={r.jobs} />))}
          </ul>
        ) : (
          <EmptyState icon={Link2} title="Paste a YouTube link to get started" hint="Videos and playlists both work. You'll pick quality and format before anything downloads." />
        )}
      </div>
    </div>
  )
}
