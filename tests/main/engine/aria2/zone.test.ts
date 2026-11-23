import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { markFromInternet } from '../../../../src/main/engine/aria2/files'

async function newFile(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ytd-zone-'))
  const file = join(dir, 'setup.exe')
  await writeFile(file, 'program')
  return file
}
const zone = (file: string): Promise<string> => readFile(`${file}:Zone.Identifier`, 'utf8')

describe('markFromInternet', () => {
  it('tags the file like a browser does, with where it came from', async () => {
    const file = await newFile()
    await markFromInternet(
      file,
      'https://example.com/get/setup.exe?x=1',
      'https://example.com/page'
    )
    expect(await zone(file)).toBe(
      '[ZoneTransfer]\r\nZoneId=3\r\nReferrerUrl=https://example.com/page\r\nHostUrl=https://example.com/get/setup.exe?x=1\r\n'
    )
    expect(await readFile(file, 'utf8')).toBe('program') // the file itself is untouched
  })

  it('works without a referrer', async () => {
    const file = await newFile()
    await markFromInternet(file, 'https://example.com/a.exe')
    expect(await zone(file)).toBe(
      '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://example.com/a.exe\r\n'
    )
  })

  it('cannot be tricked into writing its own zone line through a hidden line break in a link', async () => {
    const file = await newFile()
    // the URL parser drops the line break, so "ZoneId=0" cannot start a line of its own
    await markFromInternet(file, 'https://example.com/a\r\nZoneId=0', 'https://x.com/\nZoneId=0')
    const lines = (await zone(file)).split('\r\n')
    // the text "ZoneId=0" may sit inside a link's line, but no line of its own may start with it
    expect(lines.filter((l) => l.startsWith('ZoneId'))).toEqual(['ZoneId=3'])
    expect(
      lines.filter(
        (l) => l.startsWith('[') || l.startsWith('ReferrerUrl=') || l.startsWith('HostUrl=')
      )
    ).toHaveLength(3)
  })

  it('never fails the download when the drive cannot hold the tag', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ytd-zone-'))
    await expect(
      markFromInternet(join(dir, 'missing-folder', 'a.exe'), 'https://example.com/a.exe')
    ).resolves.toBeUndefined()
  })
})
