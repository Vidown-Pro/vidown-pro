import type {
  FileHeaders,
  HeightOption,
  PlaylistEntry,
  Preview,
  PreviewResult,
  Stream,
  VideoPage
} from '@shared/types'
import { buildPreviewArgs, type ToolPaths, type WebArgs } from './ytdlp/args'
import { classifyError } from './ytdlp/errors'
import { runYtDlp } from './ytdlp/process'

/* eslint-disable @typescript-eslint/no-explicit-any -- yt-dlp JSON is untyped */
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined
const sizeOf = (f: any): number | undefined => num(f.filesize) ?? num(f.filesize_approx)
const maxOf = (xs: (number | undefined)[]): number | undefined => {
  const known = xs.filter((x): x is number => x !== undefined)
  return known.length ? Math.max(...known) : undefined
}

function bestThumb(thumbs: any[] | undefined): string | undefined {
  if (!thumbs?.length) return undefined
  const sized = thumbs.filter((t) => num(t.width))
  return (sized.length ? sized.reduce((a, b) => (b.width > a.width ? b : a)) : thumbs.at(-1))?.url
}

function heightsOf(formats: any[]): {
  heights: HeightOption[]
  audioSizes: { m4a?: number; opus?: number }
} {
  // "-drc" variants are YouTube's dynamic-range-compressed duplicates; yt-dlp prefers the originals.
  const audio = formats.filter(
    (f) =>
      f.vcodec === 'none' && f.acodec && f.acodec !== 'none' && !String(f.format_id).includes('drc')
  )
  const bestAudio = maxOf(audio.map(sizeOf))
  const m4a = maxOf(audio.filter((f) => f.ext === 'm4a').map(sizeOf))
  const opus = maxOf(audio.filter((f) => f.acodec === 'opus').map(sizeOf))

  const byHeight = new Map<number, (number | undefined)[]>()
  for (const f of formats) {
    const h = num(f.height)
    if (!h || f.acodec !== 'none' || !f.vcodec || f.vcodec === 'none') continue
    byHeight.set(h, [...(byHeight.get(h) ?? []), sizeOf(f)])
  }
  const heights = [...byHeight.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([height, sizes]) => {
      const v = maxOf(sizes)
      return { height, size: v === undefined ? undefined : v + (bestAudio ?? 0) }
    })
  return {
    heights,
    audioSizes: { ...(m4a !== undefined && { m4a }), ...(opus !== undefined && { opus }) }
  }
}

/** Single-video entries only. A bare channel URL returns one nested playlist per tab (Videos, Live, Shorts). */
function videoEntries(entries: any[] | undefined): any[] {
  const out: any[] = []
  for (const e of entries ?? []) {
    if (!e) continue
    if (e._type === 'playlist' || Array.isArray(e.entries)) out.push(...videoEntries(e.entries))
    else if (e.id && (e.url || e.webpage_url)) out.push(e)
  }
  return out
}

export function mapPreview(json: any, url: string): Preview {
  if (json._type === 'playlist') {
    const seen = new Set<string>()
    const entries: PlaylistEntry[] = []
    for (const e of videoEntries(json.entries)) {
      const key = `${e.ie_key ?? json.extractor_key}:${e.id}`
      if (seen.has(key)) continue // the same video can appear in two tabs
      seen.add(key)
      entries.push({
        key,
        url: e.url ?? e.webpage_url,
        title: e.title ?? '[Unavailable video]',
        durationSec: num(e.duration),
        thumbnail: bestThumb(e.thumbnails)
      })
    }
    return {
      kind: 'playlist',
      url,
      title: json.title ?? 'Playlist',
      uploader: json.uploader ?? json.channel ?? undefined,
      thumbnail: json.thumbnails?.at(-1)?.url,
      entries
    }
  }
  const d =
    typeof json.upload_date === 'string' && /^\d{8}$/.test(json.upload_date)
      ? json.upload_date
      : undefined
  return {
    kind: 'video',
    url,
    key: `${json.extractor_key}:${json.id}`,
    title: json.title ?? 'Untitled',
    uploader: json.uploader ?? json.channel ?? undefined,
    durationSec: num(json.duration),
    uploadDate: d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : undefined,
    thumbnail: json.thumbnail,
    subtitleLangs: Object.keys(json.subtitles ?? {}),
    ...heightsOf(json.formats ?? [])
  }
}

/**
 * The page's own address first. If yt-dlp can't read it, the streams the browser saw it load, in order;
 * the one that works is shown under the page's address and title. If none does, the page's error stands.
 */
export async function previewPageOrStream(
  url: string,
  page: VideoPage | undefined,
  look: (target: string, headers?: FileHeaders) => Promise<PreviewResult>,
  cancelled: () => boolean
): Promise<{ result: PreviewResult; stream?: Stream }> {
  const first = await look(url, page?.headers)
  if (first.ok) return { result: first }
  for (const stream of page?.streams ?? []) {
    if (cancelled()) break
    const r = await look(stream.url, stream.headers)
    if (!r.ok || r.preview.kind !== 'video') continue
    const title = page!.title ?? r.preview.title
    const preview = { ...r.preview, url, key: `Stream:${url}`, title, fromStream: true }
    return { result: { ok: true, preview }, stream }
  }
  return { result: first }
}

/** `signal`: aborting it stops the yt-dlp lookup (e.g. the preview was closed), so it doesn't keep reading from the site. */
export async function fetchPreview(
  tools: ToolPaths,
  url: string,
  choice?: 'video' | 'playlist',
  signal?: AbortSignal,
  web?: WebArgs
): Promise<PreviewResult> {
  const out: string[] = []
  const run = runYtDlp(tools.ytdlp, buildPreviewArgs(url, tools, choice, web), (line, stream) => {
    if (stream === 'out') out.push(line)
  })
  const stop = (): void => void run.kill()
  if (signal?.aborted) stop()
  else signal?.addEventListener('abort', stop, { once: true })
  const r = await run.done
  signal?.removeEventListener('abort', stop)
  if (signal?.aborted)
    return { ok: false, error: { kind: 'unknown', message: 'Cancelled.', details: '' } }
  if (r.exitCode !== 0) return { ok: false, error: classifyError(r.stderrTail, url) }
  try {
    return { ok: true, preview: mapPreview(JSON.parse(out.join('\n')), url) }
  } catch {
    return {
      ok: false,
      error: {
        kind: 'unknown',
        message: 'Could not read the video info.',
        details: r.stderrTail.join('\n')
      }
    }
  }
}
