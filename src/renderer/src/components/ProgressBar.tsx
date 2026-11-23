import { cn } from '@/lib/utils'

type Tone = 'active' | 'paused' | 'done' | 'failed' | 'idle'

const FILL: Record<Tone, string> = {
  active: 'bg-primary',
  paused: 'bg-warning',
  done: 'bg-success',
  failed: 'bg-destructive',
  idle: 'bg-muted-foreground/40'
}

/** value undefined = size unknown: an indeterminate bar, never a fake number. */
export function ProgressBar({
  value,
  tone = 'active',
  label
}: {
  value?: number
  tone?: Tone
  label: string
}): React.JSX.Element {
  const indeterminate = value === undefined && tone === 'active'
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === undefined ? undefined : Math.round(value)}
      className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      {indeterminate ? (
        <div
          className={cn(
            'absolute inset-y-0 w-1/3 animate-[indeterminate_1.4s_ease-in-out_infinite] rounded-full',
            FILL.active
          )}
        />
      ) : (
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 ease-out', FILL[tone])}
          style={{ width: `${value ?? 0}%` }}
        />
      )}
    </div>
  )
}
