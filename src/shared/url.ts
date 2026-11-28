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

/** Any YouTube address, the home page and embeds included. */
export const isYouTubeHost = (url: string): boolean =>
  /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(hostOf(url))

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
    'jpg jpeg png gif webp bmp tif tiff svg heic avif ico psd ' +
    'mp3 wav flac m4a aac ogg opus wma weba mp4 mkv avi mov webm wmv m4v mpg 3gp flv ts ' +
    'ttf otf woff woff2'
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

// What a server says a file is -> the extension it should have.
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/flac': 'flac',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/x-7z-compressed': '7z',
  'application/vnd.rar': 'rar',
  'application/x-msdownload': 'exe',
  'application/x-msi': 'msi',
  'application/vnd.android.package-archive': 'apk',
  'application/json': 'json',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/csv': 'csv',
  // other names servers use for the same things, and more media and archive types
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'video/x-msvideo': 'avi',
  'video/avi': 'avi',
  'video/3gpp': '3gp',
  'video/mp2t': 'ts',
  'video/mpeg': 'mpg',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/x-m4v': 'm4v',
  'audio/x-m4a': 'm4a',
  'audio/mp3': 'mp3',
  'audio/x-wav': 'wav',
  'audio/x-flac': 'flac',
  'audio/aac': 'aac',
  'audio/opus': 'opus',
  'audio/webm': 'weba',
  'application/x-zip-compressed': 'zip',
  'application/x-rar-compressed': 'rar',
  'application/x-rar': 'rar',
  'application/gzip': 'gz',
  'application/x-gzip': 'gz',
  'application/x-tar': 'tar',
  'application/x-iso9660-image': 'iso',
  'application/x-msdos-program': 'exe',
  'application/epub+zip': 'epub',
  'application/rtf': 'rtf',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.ms-powerpoint': 'ppt'
}
const MEDIA = /^(image|video|audio)\/|^application\/pdf$/
// endings of server scripts: they say nothing about the file the script hands out
const SCRIPT_EXTS = new Set(['php', 'asp', 'aspx', 'jsp', 'cgi', 'ashx'])
const PICTURE_EXTS = new Set('jpg jpeg jfif png gif webp avif heic bmp tif tiff'.split(' '))
const SAME_AS: Record<string, string> = { jpeg: 'jpg', jfif: 'jpg', tiff: 'tif' }

/**
 * Gives a name the extension its type calls for, as a browser does: image links are often just
 * ".../images?q=1", and a file saved without an extension opens in nothing.
 * - no extension: the type's one is added;
 * - a server script's ("download.php"), or one picture type's on another ("a.jpg" that is a PNG):
 *   replaced;
 * - an unknown ending on a picture, video, sound or PDF: the type's one is added;
 * - anything else, or a type that says nothing ("application/octet-stream"): left alone.
 */
export function withExtension(name: string, mime?: string): string {
  const add = mime ? MIME_EXT[mime] : undefined
  if (!add) return name
  const ext = fileExt(name)
  const wrongPicture =
    mime!.startsWith('image/') && PICTURE_EXTS.has(ext) && (SAME_AS[ext] ?? ext) !== add
  if (SCRIPT_EXTS.has(ext) || wrongPicture) return `${name.slice(0, -ext.length)}${add}`
  if (ext && (FILE_EXTS.has(ext) || !MEDIA.test(mime!))) return name
  return `${name}.${add}`
}

/** Just the site of a link, for logs: the path and query of a download link can carry a one-time key. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
