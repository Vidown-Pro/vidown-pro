import { parseLine, type OutputEvent } from '../ytdlp/output'

// --human-readable=false summary line: "[#dd7721 1048576B/6291456B(16%) CN:1 DL:528441B ETA:9s]"
// (no percent and a 0B total when the server didn't say the size; no ETA until it's known)
const READOUT =
  /\[#\w+ (\d+)B\/(\d+)B(?:\(\d+%\))? CN:\d+ DL:(\d+)B(?: ETA:((?:\d+h)?(?:\d+m)?(?:\d+s)?))?/

function seconds(eta: string): number {
  const part = (unit: string): number => Number(new RegExp(`(\\d+)${unit}`).exec(eta)?.[1] ?? 0)
  return part('h') * 3600 + part('m') * 60 + part('s')
}

/** Progress from aria2c's summary lines, plus the app's own "@@FILE <path>" line once the file is in place. */
export function parseAria2Line(raw: string): OutputEvent | null {
  if (raw.startsWith('@@FILE ')) return parseLine(raw)
  const m = READOUT.exec(raw)
  if (!m) return null
  const total = Number(m[2])
  return {
    type: 'progress',
    downloaded: Number(m[1]),
    total: total > 0 ? total : undefined,
    totalIsEstimate: false,
    speed: Number(m[3]),
    eta: m[4] ? seconds(m[4]) : undefined,
    finished: false
  }
}
