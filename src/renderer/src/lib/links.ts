import { isHttpUrl, isYouTubeUrl, looksLikeFileUrl } from '@shared/url'

/** Offer a copied link once: YouTube or file links not offered last time and not already in the list. */
export function shouldOfferClipboard(
  text: string,
  lastOffered: string | undefined,
  jobUrls: string[]
): boolean {
  return (
    (isYouTubeUrl(text) || looksLikeFileUrl(text)) &&
    text !== lastOffered &&
    !jobUrls.includes(text)
  )
}

/** The web link carried by a drag-and-drop, if any (browsers send a uri-list; other apps plain text). */
export function linkFromDrop(data: { getData(type: string): string }): string | null {
  const fromList = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'))
  const link = (fromList ?? data.getData('text/plain')).trim()
  return isHttpUrl(link) ? link : null
}
