import { describe, expect, it } from 'vitest'
import { parseLine, stageForPostprocessor } from '../../../../src/main/engine/ytdlp/output'

// Lines below are real yt-dlp 2026.10.26 output shapes (paths shortened).
const P = (o: object): string => '@@P ' + JSON.stringify(o)

describe('parseLine', () => {
  it('parses a download progress line', () => {
    const line = P({
      status: 'downloading',
      downloaded_bytes: 3072,
      total_bytes: 309288,
      eta: 6,
      speed: 49957.55,
      filename: 'C:\\t\\Me at the zoo.m4a',
      _percent_str: '  1.0%'
    })
    expect(parseLine(line)).toEqual({
      type: 'progress',
      downloaded: 3072,
      total: 309288,
      totalIsEstimate: false,
      speed: 49957.55,
      eta: 6,
      finished: false
    })
  })

  it('uses estimate when total_bytes is null', () => {
    expect(
      parseLine(
        P({
          status: 'downloading',
          downloaded_bytes: 10,
          total_bytes: null,
          total_bytes_estimate: 1000
        })
      )
    ).toMatchObject({
      total: 1000,
      totalIsEstimate: true
    })
  })

  it('leaves total undefined when both are null', () => {
    const ev = parseLine(
      P({ status: 'downloading', downloaded_bytes: 10, total_bytes: null, speed: null })
    )
    expect(ev).toMatchObject({ type: 'progress', downloaded: 10, totalIsEstimate: false })
    expect(ev && 'total' in ev ? ev.total : 'missing').toBeUndefined()
    expect(ev && 'speed' in ev ? ev.speed : 'missing').toBeUndefined()
  })

  it('marks the finished line', () => {
    expect(
      parseLine(P({ status: 'finished', downloaded_bytes: 309288, total_bytes: 309288 }))
    ).toMatchObject({ finished: true })
  })

  it('parses postprocess, format and file lines', () => {
    expect(parseLine('@@PP started Merger')).toEqual({
      type: 'postprocess',
      status: 'started',
      name: 'Merger'
    })
    expect(parseLine('@@FMT 299+258')).toEqual({ type: 'format', formatId: '299+258' })
  })

  it('parses @@FILE with Arabic and emoji', () => {
    expect(parseLine('@@FILE D:\\Videos\\فيديو 🎵 (live).mkv')).toEqual({
      type: 'file',
      path: 'D:\\Videos\\فيديو 🎵 (live).mkv'
    })
  })

  it('strips a trailing carriage return', () => {
    expect(parseLine('@@FMT 140\r')).toEqual({ type: 'format', formatId: '140' })
  })

  it('parses error lines and ignores the rest', () => {
    expect(parseLine('ERROR: [youtube] aaaaaaaaaaa: This video is unavailable')).toEqual({
      type: 'error',
      text: '[youtube] aaaaaaaaaaa: This video is unavailable'
    })
    expect(parseLine('WARNING: Unknown codec iamf.001.001.Opus')).toBeNull()
    expect(parseLine('[youtube] aqz-KE-bpKQ: Downloading webpage')).toBeNull()
    expect(parseLine('@@P {broken')).toBeNull()
  })
})

describe('stageForPostprocessor', () => {
  it('names the stage the user sees', () => {
    expect(stageForPostprocessor('Merger')).toBe('Merging')
    expect(stageForPostprocessor('ExtractAudio')).toBe('Converting')
    expect(stageForPostprocessor('MoveFiles')).toBe('Finishing')
  })
})
