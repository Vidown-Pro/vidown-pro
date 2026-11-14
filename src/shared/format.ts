const UNITS = ['KB', 'MB', 'GB', 'TB']

export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(1)} ${UNITS[i]}`
}

/** Tray icon tooltip: live counts and total speed while the window is hidden. */
export function trayTooltip(s: { active: number; queued: number; speed: number }): string {
  const parts = [s.active && `${s.active} downloading · ${formatBytes(s.speed)}/s`, s.queued && `${s.queued} queued`].filter(Boolean)
  return parts.length ? `VIDown Pro — ${parts.join(' · ')}` : 'VIDown Pro'
}
