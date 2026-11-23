import { useEffect, useState } from 'react'

/** "Connected · last used …" or "Not set up yet", from when the extension last talked to the app. */
export function useBrowserSeen(): number | undefined {
  const [seenAt, setSeenAt] = useState<number>()
  useEffect(() => {
    const load = (): void =>
      void window.api.browserStatus().then(
        (s) => setSeenAt(s.seenAt),
        () => {}
      )
    load()
    window.addEventListener('focus', load) // back from the browser after setting it up
    return () => window.removeEventListener('focus', load)
  }, [])
  return seenAt
}
