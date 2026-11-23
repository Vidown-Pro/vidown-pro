import type { JobError } from '@shared/types'
import type { RunResult } from '../ytdlp/process'

const NETWORK_CODES = [2, 6, 19, 29] // timeout, network problem, DNS, server busy (503)
export const EXPIRED = 'The link expired, needs a login, or the file was removed. Download it again from the browser.'

/** Maps aria2c's exit code (and its "errorCode=N" / "status=NNN" text) to the app's error kinds. */
export function classifyAria2Error(r: RunResult): JobError {
  const details = r.stderrTail.join('\n')
  const code = r.exitCode ?? -1
  const status = Number(/status=(\d{3})/.exec(details)?.[1] ?? 0)
  if (code === 9 || /not enough space|No space left/i.test(details))
    return { kind: 'disk', message: 'Not enough disk space.', details }
  if (code === 3)
    return { kind: 'expired', message: EXPIRED, details } // 404: removed, or a temporary link that ran out
  if ((code === 22 || code === 24) && !(status === 429 || status >= 500))
    return { kind: 'expired', message: EXPIRED, details }
  if (
    NETWORK_CODES.includes(code) ||
    code === 22 ||
    /Network problem|timed out|Connection reset/i.test(details)
  )
    return { kind: 'network', message: 'Network problem — retrying automatically.', details }
  const last = [...r.stderrTail].reverse().find((l) => /errorCode=\d+ /.test(l))
  return {
    kind: 'unknown',
    message: last ? last.replace(/.*errorCode=\d+ /, '') : 'Download failed.',
    details
  }
}
