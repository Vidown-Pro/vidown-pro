import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { ToolVersions, UpdateResult } from '@shared/types'
import type { ToolPaths } from './ytdlp/args'
import { TOOL_ENV } from './ytdlp/process'

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n) || 0)
  const pb = b.split('.').map((n) => Number(n) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

function run(
  exe: string,
  args: string[],
  timeout = 60_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) =>
    execFile(exe, args, { windowsHide: true, env: TOOL_ENV, timeout }, (err, stdout, stderr) =>
      resolve({
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: String(stdout),
        stderr: String(stderr)
      })
    )
  )
}

async function firstLine(exe: string, args: string[]): Promise<string | undefined> {
  if (!existsSync(exe)) return undefined
  const r = await run(exe, args)
  return r.code === 0 ? r.stdout.split(/\r?\n/)[0].trim() : undefined
}

/** The app runs a copy of yt-dlp in user data so `yt-dlp -U` can write to it and reinstalls don't roll it back. */
export async function prepareTools(bundledBinDir: string, dataBinDir: string): Promise<ToolPaths> {
  await mkdir(dataBinDir, { recursive: true })
  const bundled = join(bundledBinDir, 'yt-dlp.exe')
  const local = join(dataBinDir, 'yt-dlp.exe')
  const [bv, lv] = await Promise.all([
    firstLine(bundled, ['--version']),
    firstLine(local, ['--version'])
  ])
  if (bv && (!lv || compareVersions(bv, lv) > 0)) await copyFile(bundled, local)
  else if (!lv) throw new Error(`yt-dlp.exe not found in ${bundledBinDir}`)
  return { ytdlp: local, binDir: bundledBinDir, deno: join(bundledBinDir, 'deno.exe') }
}

export async function toolVersions(t: ToolPaths): Promise<ToolVersions> {
  const [ytdlp, ffmpeg, deno] = await Promise.all([
    firstLine(t.ytdlp, ['--version']),
    firstLine(join(t.binDir, 'ffmpeg.exe'), ['-version']),
    firstLine(t.deno, ['--version'])
  ])
  return { ytdlp, ffmpeg: ffmpeg?.split(' ')[2], deno: deno?.split(' ')[1] }
}

let updating: Promise<UpdateResult> | undefined

/** A click while an update is running joins it: two `yt-dlp -U` runs would fight over the same exe. */
export function updateYtDlp(t: ToolPaths): Promise<UpdateResult> {
  updating ??= runUpdate(t).finally(() => (updating = undefined))
  return updating
}

async function runUpdate(t: ToolPaths): Promise<UpdateResult> {
  const r = await run(t.ytdlp, ['-U'], 300_000)
  if (r.code !== 0) {
    const lines = (r.stderr || r.stdout).split(/\r?\n/).filter((l) => l.trim())
    return { ok: false, message: lines.at(-1) ?? 'Update failed.' }
  }
  const version = await firstLine(t.ytdlp, ['--version'])
  return version
    ? { ok: true, version }
    : { ok: false, message: 'Updated, but could not read the new version.' }
}
