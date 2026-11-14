import { optionsKey } from '@shared/presets'
import type { DownloadOptions, Preset } from '@shared/types'

/** The preset that would produce the same file as these options, if any. */
export function matchPreset(o: DownloadOptions, presets: Preset[]): Preset | undefined {
  const key = optionsKey(o)
  return presets.find((p) => optionsKey(p.options) === key)
}
