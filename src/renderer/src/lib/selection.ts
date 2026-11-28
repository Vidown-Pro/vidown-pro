/** A new set with these ids ticked or unticked. */
export function withSelection(
  selected: ReadonlySet<string>,
  ids: string[],
  on: boolean
): Set<string> {
  const next = new Set(selected)
  for (const id of ids)
    if (on) next.add(id)
    else next.delete(id)
  return next
}

/** What a checkbox standing for several downloads shows. */
export function selectionState(
  ids: string[],
  selected: ReadonlySet<string>
): boolean | 'indeterminate' {
  const n = ids.filter((id) => selected.has(id)).length
  if (!n) return false
  return n === ids.length ? true : 'indeterminate'
}
