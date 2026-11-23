import { useEffect, useState } from 'react'

/** Applies the theme setting (following Windows when "system") to <html> and returns the result. */
export function useResolvedTheme(theme: 'system' | 'light' | 'dark' | undefined): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches
  )
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setSystemDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  const resolved = theme === 'dark' || (theme !== 'light' && systemDark) ? 'dark' : 'light'
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])
  return resolved
}
