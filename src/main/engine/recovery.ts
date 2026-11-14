import type { JobStatus } from '@shared/types'
import type { JobStore } from './store/job-store'

// 'interrupted' is included: the quit dialog marks running downloads that way before exiting
const UNFINISHED: JobStatus[] = ['starting', 'downloading', 'processing', 'pausing', 'interrupted']

interface RecoveryDeps {
  isYtDlpProcess(pid: number): Promise<boolean>
  killTree(pid: number): Promise<void>
  dirBytes(dir: string): Promise<number>
}

/**
 * Runs at startup, before the scheduler. Kills yt-dlp processes orphaned by a crash and marks
 * downloads that were running when the app died as "interrupted", noting how much is on disk.
 * Returns how many were interrupted.
 */
export async function reconcile(store: JobStore, deps: RecoveryDeps): Promise<number> {
  let interrupted = 0
  for (const job of store.jobs()) {
    if (job.pid !== undefined) {
      // the pid could have been reused by another program; only kill it if it's still yt-dlp
      if (await deps.isYtDlpProcess(job.pid)) await deps.killTree(job.pid)
      store.update(job.id, { pid: undefined })
    }
    if (UNFINISHED.includes(job.status)) {
      interrupted++
      store.update(job.id, { status: 'interrupted', resumeBytes: await deps.dirBytes(job.tempDir) })
    }
  }
  return interrupted
}

/** Flags completed downloads whose file was moved or deleted since. */
export async function checkMissingFiles(store: JobStore, exists: (path: string) => Promise<boolean>): Promise<void> {
  for (const job of store.jobs()) {
    if (job.status !== 'completed' || !job.filePath) continue
    const missing = !(await exists(job.filePath))
    if (missing !== !!job.fileMissing) store.update(job.id, { fileMissing: missing })
  }
}
