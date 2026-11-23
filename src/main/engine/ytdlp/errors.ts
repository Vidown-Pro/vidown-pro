import type { ErrorKind, JobError } from '@shared/types'

// Checked in order; the first match wins.
const RULES: [ErrorKind, RegExp, string][] = [
  [
    'botcheck',
    /not a bot/i,
    "YouTube wants to confirm you're not a bot. Wait a while, or lower simultaneous downloads in Settings."
  ],
  ['disk', /No space left|Errno 28|not enough space/i, 'Not enough disk space.'],
  [
    'unavailable',
    /video is unavailable|Video unavailable|Private video|has been removed|members-only|confirm your age|copyright/i,
    'This video is unavailable (private, removed, or restricted).'
  ],
  [
    'outdated',
    /HTTP Error 403|nsig extraction failed|Signature extraction failed|Unable to extract/i,
    'YouTube may have changed — update yt-dlp in Settings.'
  ],
  [
    'network',
    /timed out|getaddrinfo|Connection (reset|aborted|refused)|forcibly closed|Network is unreachable|HTTP Error (429|5\d\d)|Too Many Requests|IncompleteRead|Unable to download webpage|WinError 100\d\d/i,
    'Network problem — retrying automatically.'
  ]
]

export function classifyError(stderrTail: string[]): JobError {
  const details = stderrTail.join('\n')
  for (const [kind, re, message] of RULES) if (re.test(details)) return { kind, message, details }
  const last = [...stderrTail].reverse().find((l) => l.startsWith('ERROR: '))
  return { kind: 'unknown', message: last ? last.slice(7) : 'Download failed.', details }
}
