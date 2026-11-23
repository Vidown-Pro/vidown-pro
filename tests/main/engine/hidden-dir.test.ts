import { execFileSync } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensureHiddenDir } from '../../../src/main/engine/hidden-dir'

describe('ensureHiddenDir', () => {
  it.runIf(process.platform === 'win32')(
    'creates the folder with the Windows hidden attribute',
    async () => {
      // review minor #15: the temp folder showed up inside the user's Videos folder
      const dir = join(await mkdtemp(join(tmpdir(), 'ytd-hide-')), '.yt-downloader-temp')
      await ensureHiddenDir(dir)
      const attrs = execFileSync('attrib', [dir]).toString().split(dir)[0]
      expect(attrs).toContain('H')
    }
  )
})
