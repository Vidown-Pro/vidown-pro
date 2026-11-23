export type OutputEvent =
  | {
      type: 'progress'
      downloaded: number
      total?: number
      totalIsEstimate: boolean
      speed?: number
      eta?: number
      finished: boolean
    }
  | { type: 'postprocess'; status: string; name: string }
  | { type: 'format'; formatId: string }
  | { type: 'file'; path: string }
  | { type: 'error'; text: string }

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

/** Parses one line of yt-dlp output produced by the templates in args.ts. */
export function parseLine(raw: string): OutputEvent | null {
  const line = raw.replace(/\r$/, '')
  if (line.startsWith('@@P ')) {
    try {
      const p = JSON.parse(line.slice(4)) as Record<string, unknown>
      const exact = num(p.total_bytes)
      const estimate = num(p.total_bytes_estimate)
      return {
        type: 'progress',
        downloaded: num(p.downloaded_bytes) ?? 0,
        total: exact ?? estimate,
        totalIsEstimate: exact === undefined && estimate !== undefined,
        speed: num(p.speed),
        eta: num(p.eta),
        finished: p.status === 'finished'
      }
    } catch {
      return null
    }
  }
  if (line.startsWith('@@PP ')) {
    const [status = '', name = ''] = line.slice(5).split(' ')
    return { type: 'postprocess', status, name }
  }
  if (line.startsWith('@@FMT ')) return { type: 'format', formatId: line.slice(6).trim() }
  if (line.startsWith('@@FILE ')) return { type: 'file', path: line.slice(7) }
  if (line.startsWith('ERROR: ')) return { type: 'error', text: line.slice(7) }
  return null
}

export function stageForPostprocessor(name: string): string {
  if (name === 'Merger') return 'Merging'
  if (name === 'ExtractAudio') return 'Converting'
  return 'Finishing'
}
