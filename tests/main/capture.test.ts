import { describe, expect, it } from 'vitest'
import { parseMessage } from '../../src/main/capture'
import { EXTENSION_ID, hostBat, hostManifest } from '../../src/main/capture/register'

describe('parseMessage', () => {
  it('accepts a ping and a download with the browser headers', () => {
    expect(parseMessage('{"type":"ping"}')).toEqual({ type: 'ping' })
    expect(
      parseMessage(
        JSON.stringify({ type: 'download', id: '12', url: 'https://x.com/a.zip', cookies: 'a=1; b=2', referrer: 'https://x.com/', userAgent: 'UA' })
      )
    ).toEqual({ type: 'download', id: '12', url: 'https://x.com/a.zip', headers: { cookie: 'a=1; b=2', referer: 'https://x.com/', userAgent: 'UA' } })
  })

  it('drops headers that could inject other headers, and bad referrers', () => {
    const m = parseMessage(JSON.stringify({ type: 'download', id: '1', url: 'https://x.com/a', cookies: 'a=1\r\nX-Evil: 1', userAgent: 'U\nA', referrer: 'javascript:1' }))
    expect(m).toEqual({ type: 'download', id: '1', url: 'https://x.com/a', headers: {} })
  })

  it('rejects anything else', () => {
    expect(parseMessage('not json')).toBeNull()
    expect(parseMessage('null')).toBeNull()
    expect(parseMessage('{"type":"download","id":"1","url":"file:///C:/x"}')).toBeNull()
    expect(parseMessage('{"type":"download","url":"https://x.com/a"}')).toBeNull()
    expect(parseMessage('{"type":"exec"}')).toBeNull()
  })
})

describe('native host files', () => {
  it('runs the app exe as Node on host.js, passing the browser arguments on', () => {
    const bat = hostBat('C:\\Program Files\\VIDown Pro\\VIDown Pro.exe')
    expect(bat).toContain('set ELECTRON_RUN_AS_NODE=1')
    expect(bat).toContain('"C:\\Program Files\\VIDown Pro\\VIDown Pro.exe" "%~dp0host.js" %*')
  })

  it('only lets our extension connect', () => {
    expect(hostManifest('C:\\d\\vidown-host.bat')).toEqual({
      name: 'com.vidownpro.app',
      description: expect.any(String),
      path: 'C:\\d\\vidown-host.bat',
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`]
    })
  })
})
