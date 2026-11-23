import { useSyncExternalStore } from 'react'
import type { AppState, JobsPatch, Settings } from '@shared/types'

/** The renderer only mirrors main-process state: one snapshot, then patches. */
export function applyPatch(s: AppState, p: JobsPatch): AppState {
  const byId = new Map(s.jobs.map((j) => [j.id, j]))
  for (const j of p.upsert) byId.set(j.id, j)
  for (const id of p.remove) byId.delete(id)
  return { ...s, jobs: [...byId.values()], groups: p.groups ?? s.groups }
}

let state: AppState | null = null
let started = false
const pending: JobsPatch[] = []
const listeners = new Set<() => void>()

function set(next: AppState): void {
  state = next
  listeners.forEach((l) => l())
}

function start(): void {
  if (started) return
  started = true
  window.api.onJobs((p) => (state ? set(applyPatch(state, p)) : pending.push(p)))
  window.api.onStatus((status) => state && set({ ...state, status }))
  window.api.onSettings((settings) => state && set({ ...state, settings }))
  void window.api.getState().then((s) => set(pending.splice(0).reduce(applyPatch, s)))
}

function subscribe(l: () => void): () => void {
  start()
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, () => state)
}

/** Settings changes come back from updateSettings rather than as a patch. */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const settings = await window.api.updateSettings(patch)
  if (state) set({ ...state, settings })
  return settings
}
