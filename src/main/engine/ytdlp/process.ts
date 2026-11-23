import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export interface RunResult {
  exitCode: number | null
  stderrTail: string[]
}
export interface RunHandle {
  pid: number
  done: Promise<RunResult>
  kill(): Promise<void>
}

// yt-dlp is Python: without these, Arabic/emoji titles come out garbled on Windows consoles.
export const TOOL_ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
const TAIL = 50

/** `tailStdout`: also keep stdout lines in `stderrTail` (aria2c prints its errors there). */
export function runYtDlp(
  exe: string,
  args: string[],
  onLine: (line: string, stream: 'out' | 'err') => void,
  tailStdout = false
): RunHandle {
  const child = spawn(exe, args, { shell: false, windowsHide: true, env: TOOL_ENV })
  const tail: string[] = []
  const keep = (l: string): void => {
    tail.push(l)
    if (tail.length > TAIL) tail.shift()
  }
  createInterface({ input: child.stdout }).on('line', (l) => {
    if (tailStdout) keep(l)
    onLine(l, 'out')
  })
  createInterface({ input: child.stderr }).on('line', (l) => {
    keep(l)
    onLine(l, 'err')
  })
  const done = new Promise<RunResult>((resolve) => {
    child.on('error', (err) =>
      resolve({ exitCode: -1, stderrTail: [...tail, `ERROR: ${err.message}`] })
    )
    child.on('close', (code) => resolve({ exitCode: code, stderrTail: tail }))
  })
  const pid = child.pid ?? -1
  return { pid, done, kill: () => killTree(pid) }
}

/** yt-dlp.exe starts a child copy of itself (and ffmpeg), so the whole tree must go. */
export function killTree(pid: number): Promise<void> {
  if (pid <= 0) return Promise.resolve()
  return new Promise((resolve) =>
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve())
  )
}

export function isToolProcess(pid: number): Promise<boolean> {
  return new Promise((resolve) =>
    execFile(
      'tasklist',
      ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
      { windowsHide: true },
      (err, stdout) => resolve(!err && /"(yt-dlp|aria2c)\.exe"/.test(stdout.toLowerCase()))
    )
  )
}
