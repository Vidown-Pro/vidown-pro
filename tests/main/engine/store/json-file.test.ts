import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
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

  it('serializes concurrent writes', async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => writeJsonAtomic(file, { i })))
    expect(await readJson(file, null)).toEqual({ i: 19 })
  })
})
