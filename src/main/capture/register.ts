import { execFile } from 'node:child_process'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const HOST_NAME = 'com.vidownpro.app'
/** Fixed by the "key" in extension/manifest.json, so the unpacked extension always gets this ID. */
export const EXTENSION_ID = 'ffhdepmgenfjjbihckdmclmfhbapiiki'
const REG_KEYS = [
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,
  `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${HOST_NAME}`
]

export interface Launch {
  exe: string // the app's exe; the host runs it as plain Node, and starts it normally when the app is closed
  args: string[] // how to start the app in the tray only
}

/** The .bat Chrome/Edge start: the app's own exe in Node mode running host.js. chcp: paths may not be ASCII. */
export function hostBat(exe: string): string {
  return [
    '@echo off',
    'chcp 65001 >nul',
    'set ELECTRON_RUN_AS_NODE=1',
    `"${exe}" "%~dp0host.js" %*`,
    ''
  ].join('\r\n')
}

export function hostManifest(batPath: string): object {
  return {
    name: HOST_NAME,
    description: 'VIDown Pro — takes over browser downloads',
    path: batPath,
    type: 'stdio',
    allowed_origins: [`chrome-extension://${EXTENSION_ID}/`]
  }
}

const reg = (args: string[]): Promise<void> =>
  new Promise((resolve, reject) =>
    execFile('reg', args, { windowsHide: true }, (e) => (e ? reject(e) : resolve()))
  )

/**
 * Writes the host files into `dir` and points Chrome's and Edge's registry entries (per user, no
 * admin) at them. Runs on every start, so it repairs itself after the app moves or updates.
 */
export async function registerNativeHost(
  dir: string,
  hostScript: string,
  launch: Launch,
  /** false in test runs, so they don't re-point Chrome and Edge away from the installed app */
  registry = true
): Promise<void> {
  await mkdir(dir, { recursive: true })
  const bat = join(dir, 'vidown-host.bat')
  const manifest = join(dir, `${HOST_NAME}.json`)
  await copyFile(hostScript, join(dir, 'host.js'))
  await writeFile(join(dir, 'launch.json'), JSON.stringify(launch, null, 2))
  await writeFile(bat, hostBat(launch.exe))
  await writeFile(manifest, JSON.stringify(hostManifest(bat), null, 2))
  if (registry)
    for (const key of REG_KEYS) await reg(['add', key, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'])
}
