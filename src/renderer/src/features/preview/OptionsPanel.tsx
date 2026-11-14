import type { AudioFormat, Container, DownloadOptions, HeightOption } from '@shared/types'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { estimateMp3Size, formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

interface Props {
  options: DownloadOptions
  onChange: (o: DownloadOptions) => void
  heights: HeightOption[]
  audioSizes?: { m4a?: number; opus?: number }
  durationSec?: number
  /** false for playlists: sizes per video are unknown */
  showSizes?: boolean
}

function Choice({ selected, onSelect, label, hint, detail }: { selected: boolean; onSelect: () => void; label: string; hint?: string; detail?: string }): React.JSX.Element {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex h-9 w-full items-center gap-3 rounded-md border px-3 text-left text-[13px] transition-colors duration-150',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        selected ? 'border-primary bg-primary/5' : 'border-transparent hover:bg-muted'
      )}
    >
      <span aria-hidden className={cn('flex size-4 items-center justify-center rounded-full border', selected ? 'border-primary' : 'border-input')}>
        {selected && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <span className="font-medium">{label}</span>
      {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
      {detail && <span className="ml-auto text-[12px] text-muted-foreground tabular-nums">{detail}</span>}
    </button>
  )
}

export function OptionsPanel({ options, onChange, heights, audioSizes = {}, durationSec, showSizes = true }: Props): React.JSX.Element {
  const size = (n?: number): string | undefined => (!showSizes ? undefined : n === undefined ? '—' : `~${formatBytes(n)}`)
  const set = (patch: Partial<DownloadOptions>): void => onChange({ ...options, ...patch })
  // maxHeight is a cap: 720 on a 480p-max video selects 480
  const shownHeight = options.maxHeight === null ? null : (heights.find((h) => h.height <= options.maxHeight!)?.height ?? null)
  const audio: { format: AudioFormat; kbps?: 128 | 192; label: string; hint: string; bytes?: number }[] = [
    { format: 'm4a', label: 'M4A', hint: 'Original quality', bytes: audioSizes.m4a },
    { format: 'opus', label: 'Opus', hint: 'Original quality', bytes: audioSizes.opus },
    { format: 'mp3', kbps: 192, label: 'MP3 192 kbps', hint: 'Converted', bytes: durationSec ? estimateMp3Size(durationSec, 192) : undefined },
    { format: 'mp3', kbps: 128, label: 'MP3 128 kbps', hint: 'Converted', bytes: durationSec ? estimateMp3Size(durationSec, 128) : undefined }
  ]

  return (
    <div className="space-y-4">
      <Tabs value={options.mode} onValueChange={(v) => set({ mode: v as DownloadOptions['mode'] })}>
        <TabsList className="w-full">
          <TabsTrigger value="video">Video</TabsTrigger>
          <TabsTrigger value="audio">Audio only</TabsTrigger>
        </TabsList>
      </Tabs>

      {options.mode === 'video' ? (
        <>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">Quality</h3>
            <div role="radiogroup" aria-label="Quality" className="space-y-1">
              <Choice selected={shownHeight === null} onSelect={() => set({ maxHeight: null })} label="Best available" detail={size(heights[0]?.size)} />
              {heights.map((h) => (
                <Choice key={h.height} selected={shownHeight === h.height} onSelect={() => set({ maxHeight: h.height })} label={`${h.height}p`} detail={size(h.size)} />
              ))}
            </div>
          </section>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">Format</h3>
            <div role="radiogroup" aria-label="Format" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {(['mkv', 'mp4', 'webm'] as Container[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={options.container === c}
                  onClick={() => set({ container: c })}
                  className={cn(
                    'h-8 rounded-md text-[13px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    options.container === c ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {c.toUpperCase()}
                </button>
              ))}
            </div>
            {options.container === 'mp4' && (options.maxHeight === null || options.maxHeight > 1080) && (
              <p className="text-[12px] text-muted-foreground">Above 1080p YouTube only offers VP9/AV1 — some older devices can&apos;t play it.</p>
            )}
          </section>
        </>
      ) : (
        <section className="space-y-1.5">
          <h3 className="text-[12px] font-medium text-muted-foreground">Audio format</h3>
          <div role="radiogroup" aria-label="Audio format" className="space-y-1">
            {audio.map((a) => (
              <Choice
                key={a.label}
                selected={options.audioFormat === a.format && (a.format !== 'mp3' || options.mp3Kbps === a.kbps)}
                onSelect={() => set({ audioFormat: a.format, ...(a.kbps && { mp3Kbps: a.kbps }) })}
                label={a.label}
                hint={a.hint}
                detail={size(a.bytes)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
