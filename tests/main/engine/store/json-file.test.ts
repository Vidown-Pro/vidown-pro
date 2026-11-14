import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { readJson, writeJsonAtomic } from '../../../../src/main/engine/store/json-file'

let dir: string
let file: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ytd-json-'))
  file = join(dir, 'x.json')
})

describe('json-file', () => {
  it('round-trips', async () => {
    await writeJsonAtomic(file, { a: 1 })
    expect(await readJson(file, null)).toEqual({ a: 1 })
  })

  it('falls back to .bak when main file is corrupt', async () => {
    await writeJsonAtomic(file, { v: 1 })
    await writeJsonAtomic(file, { v: 2 })
    await writeFile(file, '{')
    expect(await readJson(file, null)).toEqual({ v: 1 })
  })

  it('returns fallback when nothing exists', async () => {
    expect(await readJson(file, { empty: true })).toEqual({ empty: true })
  })

  it('leaves no .tmp file', async () => {
    await writeJsonAtomic(file, { v: 1 })
    await writeJsonAtomic(file, { v: 2 })
    expect((await readdir(dir)).sort()).toEqual(['x.json', 'x.json.bak'])
  })

  it('coalesces a burst of writes: only the first and the latest reach disk', async () => {
    // review finding: 1,000 back-to-back saves each rewrote the whole file
    await Promise.all(Array.from({ length: 100 }, (_, i) => writeJsonAtomic(file, { i })))
    expect(await readJson(file, null)).toEqual({ i: 99 })
    expect(JSON.parse(await readFile(file + '.bak', 'utf8'))).toEqual({ i: 0 })
  })

  it('keeps a copy instead of losing data when both files are unreadable', async () => {
    await writeFile(file, '\0\0\0')
    await writeFile(file + '.bak', '\0\0')
    expect(await readJson(file, { empty: true })).toEqual({ empty: true })
    expect((await readdir(dir)).some((f) => f.startsWith('x.json.corrupt-'))).toBe(true)
  })

  it('serializes concurrent writes', async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => writeJsonAtomic(file, { i })))
    expect(await readJson(file, null)).toEqual({ i: 19 })
  })
})
