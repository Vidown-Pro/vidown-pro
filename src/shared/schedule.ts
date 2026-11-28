const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Whether `now` is inside the daily download window. A window may run past midnight (23:00 to 07:00);
 * the same start and end means all day.
 */
export function inWindow(now: Date, from: string, to: string): boolean {
  const t = now.getHours() * 60 + now.getMinutes()
  const a = minutes(from)
  const b = minutes(to)
  if (a === b) return true
  return a < b ? t >= a && t < b : t >= a || t < b
}
