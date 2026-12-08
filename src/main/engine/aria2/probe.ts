import type { FileHeaders, FileProbe } from '@shared/types'
import { withExtension } from '@shared/url'
import { cookieHeader } from './cookies'
import { safeFileName } from './files'

const decode = (s: string): string => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * fetch reads a header one byte per character, but many sites put the name in it as raw UTF-8 (Arabic
 * names, for one). Read it as UTF-8 when it is valid UTF-8; otherwise it really was one byte each.
 */
function rawUtf8(s: string): string {
  if ([...s].some((c) => c.charCodeAt(0) > 255)) return s // already decoded
  const text = Buffer.from(s, 'latin1').toString('utf8')
  return text.includes('�') ? s : text
}

/** File name from a Content-Disposition header: `filename*=UTF-8''…` wins over `filename="…"`. */
export function nameFromDisposition(cd: string | null): string | undefined {
  if (!cd) return undefined
  const star = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(cd)
  if (star) return decode(star[1].trim().replace(/^"|"$/g, ''))
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(cd)
  return plain ? rawUtf8((plain[2] ?? plain[1]).trim()) || undefined : undefined
}

/** The last part of the link's path, or the site name when the path is empty. */
export function nameFromUrl(url: string): string {
  try {
    const u = new URL(url)
    const last = u.pathname.split('/').filter(Boolean).pop()
    return last ? decode(last) : u.hostname
  } catch {
    return 'download'
  }
}

/**
 * A browser sends a cookie's Arabic or Chinese text as raw UTF-8 bytes. fetch rejects any character
 * past Latin-1 outright (the whole probe failed), but sends Latin-1 characters as single bytes: so give it the bytes.
 */
const utf8Bytes = (s: string): string => Buffer.from(s, 'utf8').toString('latin1')

export function requestHeaders(h: FileHeaders = {}): Record<string, string> {
  return {
    ...(h.cookies?.length && { Cookie: utf8Bytes(cookieHeader(h.cookies)) }),
    ...(h.referer && { Referer: h.referer }),
    ...(h.userAgent && { 'User-Agent': h.userAgent })
  }
}

/**
 * Asks the server for one byte to learn the file's name, size, type and whether it can resume,
 * then hangs up. Never throws: a failed probe still returns a usable name.
 */
export async function probeFile(
  url: string,
  headers?: FileHeaders,
  timeoutMs = 15_000
): Promise<FileProbe> {
  const fallback = { url, name: safeFileName(nameFromUrl(url)), resumable: false, isPage: false }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      headers: { ...requestHeaders(headers), Range: 'bytes=0-0' },
      signal: ctl.signal,
      redirect: 'follow'
    })
    void res.body?.cancel().catch(() => {})
    if (!res.ok) return { ...fallback, error: `The server answered ${res.status}.` }
    const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || undefined
    const total = /\/(\d+)\s*$/.exec(res.headers.get('content-range') ?? '')?.[1]
    const length = res.status === 200 ? res.headers.get('content-length') : null
    const size = total ? Number(total) : length ? Number(length) : undefined
    return {
      url,
      name: withExtension(
        safeFileName(
          nameFromDisposition(res.headers.get('content-disposition')) ?? nameFromUrl(res.url || url)
        ),
        mime
      ),
      size: size && size > 0 ? size : undefined,
      resumable: res.status === 206 || res.headers.get('accept-ranges')?.toLowerCase() === 'bytes',
      mime,
      isPage: mime === 'text/html' || mime === 'application/xhtml+xml'
    }
  } catch (e) {
    // only the code (ECONNRESET, ENOTFOUND, a certificate error) goes in the log: a message can hold the link
    const why = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name
    return {
      ...fallback,
      error: ctl.signal.aborted
        ? 'The server took too long to answer.'
        : `Could not reach the server (${why}).`
    }
  } finally {
    clearTimeout(timer)
  }
}
