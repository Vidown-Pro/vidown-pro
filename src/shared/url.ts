export function isHttpUrl(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 2048) return false
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'])

/** A YouTube link that points at something (video, playlist, shorts, channel), not the home page. */
export function isYouTubeUrl(url: string): boolean {
  if (!isHttpUrl(url)) return false
  const u = new URL(url)
  return YOUTUBE_HOSTS.has(u.hostname) && (u.pathname.length > 1 || u.searchParams.has('v') || u.searchParams.has('list'))
}

/** A watch link that also carries a playlist: ask "this video or the whole list?" before fetching. */
export function needsPlaylistChoice(url: string): boolean {
  try {
    const u = new URL(url)
    if (!u.searchParams.get('list')) return false
    return u.hostname === 'youtu.be' || u.searchParams.has('v')
  } catch {
    return false
  }
}
