import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pruneLogs } from '../../src/main/log'

describe('pruneLogs', () => {
  it('removes day files older than two weeks and keeps everything else', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ytd-log-'))
    const now = Date.UTC(2026, 10, 24, 12) // 2026-11-24
    for (const name of [
      '2026-11-24.log', // today
      '2026-11-10.log', // exactly 14 days ago: kept
      '2026-11-09.log', // 15 days ago: removed
      '2025-01-01.log', // long ago: removed
      'notes.txt', // not ours: left alone
      '2025-01-01.log.bak' // not a day file: left alone
    ])
      await writeFile(join(dir, name), 'x')
    pruneLogs(dir, now)
    expect((await readdir(dir)).sort()).toEqual([
      '2025-01-01.log.bak',
      '2026-11-10.log',
      '2026-11-24.log',
      'notes.txt'
    ])
  })

  it('does nothing in an empty folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ytd-log-'))
    pruneLogs(dir)
    expect(await readdir(dir)).toEqual([])
  })
})
