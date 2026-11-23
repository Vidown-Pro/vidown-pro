export function isHttpUrl(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 2048) return false
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be'
])

/** A YouTube link that points at something (video, playlist, shorts, channel), not the home page. */
export function isYouTubeUrl(url: string): boolean {
  if (!isHttpUrl(url)) return false
  const u = new URL(url)
  return (
    YOUTUBE_HOSTS.has(u.hostname) &&
    (u.pathname.length > 1 || u.searchParams.has('v') || u.searchParams.has('list'))
  )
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

// Common downloadable file types: a copied link ending in one of these is offered as a file download.
const FILE_EXTS = new Set(
  (
    'exe msi msix appx apk zip rar 7z tar gz tgz bz2 xz iso img dmg bin ' +
    'pdf doc docx xls xlsx ppt pptx odt ods txt csv rtf epub ' +
    'jpg jpeg png gif webp bmp tif tiff svg heic psd ' +
    'mp3 wav flac m4a aac ogg opus wma mp4 mkv avi mov webm wmv m4v ttf otf woff woff2'
  ).split(' ')
)

/** The link's path ends in a known file extension, e.g. ".../setup.exe" or ".../photo.jpg?x=1". */
export function looksLikeFileUrl(url: string): boolean {
  if (!isHttpUrl(url) || isYouTubeUrl(url)) return false
  const name = new URL(url).pathname.split('/').pop() ?? ''
  const dot = name.lastIndexOf('.')
  return dot > 0 && FILE_EXTS.has(name.slice(dot + 1).toLowerCase())
}

/** The extension of a file name, lowercase, without the dot ("" when there's none). */
export function fileExt(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** Just the site of a link, for logs: the path and query of a download link can carry a one-time key. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
