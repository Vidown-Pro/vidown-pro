// shadcn's 'cn' package: clsx + tailwind-merge in one; the generated components import it directly
export { cn } from 'cn'

/** Strips Electron's "Error invoking remote method 'api:x': Error:" wrapper from IPC errors. */
export function errorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
