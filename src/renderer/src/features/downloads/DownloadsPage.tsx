import { Link2 } from 'lucide-react'
import type { AppState, Job } from '@shared/types'
import { EmptyState } from '@/components/EmptyState'
import { UrlBar } from '../add-url/UrlBar'
import { InterruptedBanner } from '../shell/InterruptedBanner'
import { JobRow } from './JobRow'

const FINISHED = new Set(['completed', 'cancelled'])

/** Unfinished work in queue order on top, finished downloads (newest first) below. */
export function sortJobs(jobs: Job[]): Job[] {
  const open = jobs.filter((j) => !FINISHED.has(j.status)).sort((a, b) => a.queueOrder - b.queueOrder)
  const done = jobs.filter((j) => FINISHED.has(j.status)).sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt))
  return [...open, ...done]
}

export function DownloadsPage({ state, onAdd }: { state: AppState; onAdd: (url: string) => void }): React.JSX.Element {
  const jobs = sortJobs(state.jobs)
  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-5 pt-5 pb-4">
        <h1 className="mb-3 text-lg font-semibold tracking-tight">Downloads</h1>
        <UrlBar onSubmit={onAdd} />
      </header>
      <InterruptedBanner state={state} />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {jobs.length ? (
          <ul className="space-y-0.5" aria-label="Downloads">
            {jobs.map((j) => (
              <JobRow key={j.id} job={j} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={Link2} title="Paste a YouTube link to get started" hint="Videos and playlists both work. You'll pick quality and format before anything downloads." />
        )}
      </div>
    </div>
  )
}
