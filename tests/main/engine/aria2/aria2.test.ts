import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildAria2Args } from '../../../../src/main/engine/aria2/args'
import { cookieHeader, cookiesToNetscape } from '../../../../src/main/engine/aria2/cookies'
import { classifyAria2Error } from '../../../../src/main/engine/aria2/errors'
import { EXPIRED } from '../../../../src/main/engine/ytdlp/errors'
import { claimPath, moveIntoPlace, safeFileName } from '../../../../src/main/engine/aria2/files'
import { parseAria2Line } from '../../../../src/main/engine/aria2/output'
import { nameFromDisposition, nameFromUrl } from '../../../../src/main/engine/aria2/probe'
import type { BrowserCookie, FileInfo, Job, JobError } from '../../../../src/shared/types'
import { mkJob } from '../../../helpers/jobs'

const fileJob = (file: Partial<FileInfo> = {}): Job =>
  mkJob(1, {
    url: 'https://example.com/a.zip',
    file: { name: 'a.zip', resumable: true, connections: 8, ...file }
  })

describe('buildAria2Args', () => {
  it('uses N connections and continues when the server can resume', () => {
    const a = buildAria2Args(fileJob(), { rateLimit: '512K', parentPid: 42 })
    expect(a).toContain('--split=8')
    expect(a).toContain('--continue=true')
    expect(a).toContain('--allow-overwrite=false')
    // pause kills aria2c, so progress must be saved all the time or resuming starts over
    expect(a).toContain('--auto-save-interval=1')
    expect(a).toContain('--max-download-limit=512K')
    expect(a).toContain('--stop-with-process=42')
    expect(a).toContain(`--dir=${fileJob().tempDir}`)
    expect(a.at(-1)).toBe('https://example.com/a.zip')
  })

  it('uses one connection and starts over when the server cannot resume', () => {
    const a = buildAria2Args(fileJob({ resumable: false }))
    expect(a).toContain('--split=1')
    expect(a).toContain('--continue=false')
    expect(a).toContain('--allow-overwrite=true')
  })

  it('passes the referrer and user agent, and loads cookies from the file it is given', () => {
    const job = fileJob({ hasCookies: true, referer: 'https://example.com/', userAgent: 'UA' })
    const cookieFile = join(tmpdir(), 'cookies', 'j1.txt')
    const a = buildAria2Args(job, { cookieFile })
    expect(a).toEqual(
      expect.arrayContaining([
        `--load-cookies=${cookieFile}`,
        '--referer=https://example.com/',
        '--user-agent=UA'
      ])
    )
    // never a Cookie header: aria2 would send it to every site a redirect leads to
    expect(a.join(' ')).not.toMatch(/Cookie:/i)
    expect(buildAria2Args(fileJob()).join(' ')).not.toContain('--load-cookies')
  })
})

describe('cookies', () => {
  const c = (o: Partial<BrowserCookie>): BrowserCookie => ({
    name: 'a',
    value: '1',
    domain: 'example.com',
    path: '/',
    secure: false,
    hostOnly: true,
    ...o
  })

  it('writes the Netscape format aria2 reads: host-only vs. whole-domain, session vs. expiring', () => {
    const text = cookiesToNetscape([
      c({}),
      c({
        name: 'b',
        value: '2',
        domain: 'example.com',
        hostOnly: false,
        secure: true,
        expires: 1900000000.7
      }),
      c({ name: 'c', value: '3', domain: '.example.org', hostOnly: false, path: '/app' })
    ])
    expect(text.split('\n')).toEqual([
      '# Netscape HTTP Cookie File',
      'example.com\tFALSE\t/\tFALSE\t0\ta\t1',
      '.example.com\tTRUE\t/\tTRUE\t1900000000\tb\t2',
      '.example.org\tTRUE\t/app\tFALSE\t0\tc\t3',
      ''
    ])
  })

  it('skips a cookie that could break out of its line', () => {
    const text = cookiesToNetscape([
      c({ value: 'x\n.evil.com\tTRUE\t/\tFALSE\t0\tsteal\t1' }),
      c({ name: 'ok' })
    ])
    expect(text).not.toContain('evil')
    expect(text).toContain('\tok\t1')
  })

  it('builds a Cookie header for the probe', () => {
    expect(cookieHeader([c({}), c({ name: 'b', value: '2' })])).toBe('a=1; b=2')
  })
})

describe('parseAria2Line', () => {
  it('reads a summary line (real aria2c 1.37 output)', () => {
    expect(parseAria2Line('[#dd7721 1048576B/6291456B(16%) CN:1 DL:528441B ETA:9s]')).toEqual({
      type: 'progress',
      downloaded: 1048576,
      total: 6291456,
      totalIsEstimate: false,
      speed: 528441,
      eta: 9,
      finished: false
    })
    expect(parseAria2Line('[#dd7721 0B/6291456B(0%) CN:1 DL:16137B ETA:1h6m29s]')).toMatchObject({
      eta: 3989
    })
  })

  it('handles an unknown size and no ETA', () => {
    expect(parseAria2Line('[#a1 5000B/0B CN:1 DL:100B]')).toMatchObject({
      downloaded: 5000,
      total: undefined,
      eta: undefined
    })
  })

  it('reads the app-added file line and ignores everything else', () => {
    expect(parseAria2Line('@@FILE D:\\Downloads\\a.zip')).toEqual({
      type: 'file',
      path: 'D:\\Downloads\\a.zip'
    })
    expect(parseAria2Line('FILE: out/t.bin')).toBeNull()
    expect(parseAria2Line('Download Results:')).toBeNull()
  })
})

describe('classifyAria2Error', () => {
  const r = (exitCode: number, ...lines: string[]): JobError =>
    classifyAria2Error({ exitCode, stderrTail: lines })
  it('maps exit codes (real aria2c 1.37 text)', () => {
    expect(r(3, '  -> [HttpSkipResponseCommand.cc:218] errorCode=3 Resource not found').kind).toBe(
      'expired'
    )
    const e = r(
      22,
      '  -> [HttpSkipResponseCommand.cc:239] errorCode=22 The response status is not successful. status=403'
    )
    expect(e).toMatchObject({ kind: 'expired', message: EXPIRED })
    expect(r(24, 'errorCode=24 Authorization failed.').message).toBe(EXPIRED)
    expect(r(29, 'errorCode=29 The response status is not successful. status=503').kind).toBe(
      'network'
    )
    expect(r(22, 'errorCode=22 The response status is not successful. status=502').kind).toBe(
      'network'
    )
    expect(
      r(
        1,
        'Exception: [AbstractCommand.cc:312] errorCode=1 Network problem has occurred. cause:refused'
      ).kind
    ).toBe('network')
    expect(r(19, 'errorCode=19 Name resolution for x failed').kind).toBe('network')
    expect(r(9, 'errorCode=9 not enough space').kind).toBe('disk')
  })

  it('shows aria2c own message for anything else', () => {
    expect(r(1, '  -> [X.cc:1] errorCode=1 Something odd')).toMatchObject({
      kind: 'unknown',
      message: 'Something odd'
    })
    expect(r(-1).message).toBe('Download failed.')
  })
})

describe('file names', () => {
  it('makes names Windows accepts', () => {
    expect(safeFileName('a/b:c?.zip')).toBe('a_b_c_.zip')
    expect(safeFileName('  name. ')).toBe('name')
    expect(safeFileName('con.txt')).toBe('_con.txt')
    expect(safeFileName('')).toBe('download')
  })

  it('never reuses an existing name', async () => {
    const d = await mkdtemp(join(tmpdir(), 'ytd-claim-'))
    await writeFile(join(d, 'a.zip'), 'x')
    await writeFile(join(d, 'a (1).zip'), 'x')
    expect(await claimPath(d, 'a.zip')).toBe(join(d, 'a (2).zip'))
    expect(await claimPath(d, 'b.zip')).toBe(join(d, 'b.zip'))
  })

  it('gives different names to downloads that finish at the same moment', async () => {
    const d = await mkdtemp(join(tmpdir(), 'ytd-claim-'))
    const paths = await Promise.all(Array.from({ length: 8 }, () => claimPath(d, 'same.zip')))
    expect(new Set(paths).size).toBe(8)
  })

  it('moves two same-named files at once without losing either', async () => {
    const d = await mkdtemp(join(tmpdir(), 'ytd-move-'))
    const from = ['one', 'two', 'three'].map((n) => join(d, `${n}.part`))
    await Promise.all(from.map((f, i) => writeFile(f, `content ${i}`)))
    const to = await Promise.all(from.map((f) => moveIntoPlace(f, join(d, 'out'), 'report.zip')))
    expect(new Set(to).size).toBe(3)
    const saved = await Promise.all(to.map((p) => readFile(p, 'utf8')))
    expect(saved.sort()).toEqual(['content 0', 'content 1', 'content 2'])
    expect(await readdir(join(d, 'out'))).toHaveLength(3)
  })

  it('leaves no empty placeholder when the move fails', async () => {
    const d = await mkdtemp(join(tmpdir(), 'ytd-move-'))
    await expect(moveIntoPlace(join(d, 'missing.part'), join(d, 'out'), 'x.zip')).rejects.toThrow()
    expect(await readdir(join(d, 'out'))).toEqual([])
  })

  it('reads names from headers and links', () => {
    expect(nameFromDisposition('attachment; filename="test file.bin"')).toBe('test file.bin')
    expect(
      nameFromDisposition('attachment; filename="x.bin"; filename*=UTF-8\'\'%D9%85%D9%84%D9%81.pdf')
    ).toBe('ملف.pdf')
    expect(nameFromDisposition('attachment; filename=plain.zip')).toBe('plain.zip')
    expect(nameFromDisposition('inline')).toBeUndefined()
    // raw UTF-8 bytes in the header, as fetch hands them over (one character per byte)
    const raw = Buffer.from('attachment; filename="ملف.pdf"', 'utf8').toString('latin1')
    expect(nameFromDisposition(raw)).toBe('ملف.pdf')
    // a name that really is one byte per letter stays as it is
    expect(nameFromDisposition('attachment; filename="café.txt"')).toBe('café.txt')
    expect(nameFromUrl('https://x.com/dl/My%20App.exe?token=1')).toBe('My App.exe')
    expect(nameFromUrl('https://x.com/')).toBe('x.com')
  })
})
