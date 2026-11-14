import { DEFAULT_OPTIONS } from '@shared/presets'
import type { Job } from '@shared/types'

export function mkJob(i: number, patch: Partial<Job> = {}): Job {
  return {
    id: `j${i}`,
    key: `Youtube:v${i}`,
    url: `https://www.youtube.com/watch?v=v${i}`,
    title: `Video ${i}`,
    options: DEFAULT_OPTIONS,
    outDir: 'D:\\V',
    tempDir: `D:\\V\\.yt-downloader-temp\\j${i}`,
    status: 'queued',
    queueOrder: i,
    attempts: 0,
    createdAt: 1_000,
    ...patch
  }
}

/** Lets pending promise chains (exit handlers, stat calls) run. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r))
}
