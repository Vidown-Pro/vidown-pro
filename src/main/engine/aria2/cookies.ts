import type { BrowserCookie } from '@shared/types'

/** The file name inside a job's temp folder; it goes away with the folder (finish, cancel, remove). */
export const COOKIE_FILE = 'cookies.txt'

const CLEAN = /^[^\t\r\n]*$/

/**
 * aria2's `--load-cookies` file (Netscape format). Unlike a "Cookie:" header, each cookie is sent only to
 * the site it belongs to, like a browser does, so a redirect to another site doesn't leak the login.
 * Columns: domain, include subdomains, path, secure, expiry (0 = session), name, value.
 */
export function cookiesToNetscape(cookies: BrowserCookie[]): string {
  const lines = cookies
    .filter((c) => [c.name, c.value, c.domain, c.path].every((v) => CLEAN.test(v)))
    .map((c) => {
      const domain = c.hostOnly
        ? c.domain.replace(/^\./, '')
        : c.domain.startsWith('.')
          ? c.domain
          : `.${c.domain}`
      return [
        domain,
        c.hostOnly ? 'FALSE' : 'TRUE',
        c.path,
        c.secure ? 'TRUE' : 'FALSE',
        Math.floor(c.expires ?? 0),
        c.name,
        c.value
      ].join('\t')
    })
  return ['# Netscape HTTP Cookie File', ...lines, ''].join('\n')
}

/** "a=1; b=2" for a request to a URL the cookies were already picked for (the probe). */
export function cookieHeader(cookies: BrowserCookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}
