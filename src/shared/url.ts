export function isHttpUrl(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 2048) return false
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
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
