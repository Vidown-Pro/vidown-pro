import { describe, expect, it } from 'vitest'
import { buildAria2Args } from '../../../../src/main/engine/aria2/args'
import { classifyAria2Error, EXPIRED } from '../../../../src/main/engine/aria2/errors'
import { freePath, safeFileName } from '../../../../src/main/engine/aria2/files'
import { parseAria2Line } from '../../../../src/main/engine/aria2/output'
import { nameFromDisposition, nameFromUrl } from '../../../../src/main/engine/aria2/probe'
import type { FileInfo, Job, JobError } from '../../../../src/shared/types'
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

  it('passes the browser headers', () => {
    const a = buildAria2Args(
      fileJob({ headers: { cookie: 'a=1; b=2', referer: 'https://example.com/', userAgent: 'UA' } })
    )
    expect(a).toEqual(
      expect.arrayContaining([
        '--header',
        'Cookie: a=1; b=2',
        '--referer=https://example.com/',
        '--user-agent=UA'
      ])
    )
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
      'unavailable'
    )
    const e = r(
      22,
      '  -> [HttpSkipResponseCommand.cc:239] errorCode=22 The response status is not successful. status=403'
    )
    expect(e).toMatchObject({ kind: 'unavailable', message: EXPIRED })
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
    const taken = new Set(['D:\\d\\a.zip', 'D:\\d\\a (1).zip'])
    expect(await freePath('D:\\d', 'a.zip', async (p) => taken.has(p))).toBe('D:\\d\\a (2).zip')
    expect(await freePath('D:\\d', 'b.zip', async (p) => taken.has(p))).toBe('D:\\d\\b.zip')
  })

  it('reads names from headers and links', () => {
    expect(nameFromDisposition('attachment; filename="test file.bin"')).toBe('test file.bin')
    expect(
      nameFromDisposition('attachment; filename="x.bin"; filename*=UTF-8\'\'%D9%85%D9%84%D9%81.pdf')
    ).toBe('ملف.pdf')
    expect(nameFromDisposition('attachment; filename=plain.zip')).toBe('plain.zip')
    expect(nameFromDisposition('inline')).toBeUndefined()
    expect(nameFromUrl('https://x.com/dl/My%20App.exe?token=1')).toBe('My App.exe')
    expect(nameFromUrl('https://x.com/')).toBe('x.com')
  })
})
