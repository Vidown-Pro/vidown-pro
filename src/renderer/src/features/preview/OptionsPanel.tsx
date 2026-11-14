import { useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import type { AudioFormat, Container, DownloadOptions, HeightOption, Preset, SponsorBlockMode, SubtitleOptions } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { estimateMp3Size, formatBytes } from '@/lib/format'
import { matchPreset } from '@/lib/presets'
import { cn } from '@/lib/utils'

interface Props {
  options: DownloadOptions
  onChange: (o: DownloadOptions) => void
  heights: HeightOption[]
  presets: Preset[]
  onSavePreset: (name: string) => void
  audioSizes?: { m4a?: number; opus?: number }
  durationSec?: number
  /** languages the video lists; undefined for playlists (type them instead) */
  subtitleLangs?: string[]
  /** false for playlists: sizes per video are unknown */
  showSizes?: boolean
}

const focusRing = 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

function Choice({ selected, onSelect, label, hint, detail }: { selected: boolean; onSelect: () => void; label: string; hint?: string; detail?: string }): React.JSX.Element {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex h-9 w-full items-center gap-3 rounded-md border px-3 text-left text-[13px] transition-colors duration-150',
        focusRing,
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

function Segmented<T extends string>({ value, items, onChange, label }: { value: T; items: { value: T; label: string }[]; onChange: (v: T) => void; label: string }): React.JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1">
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          role="radio"
          aria-checked={value === i.value}
          onClick={() => onChange(i.value)}
          className={cn(
            'h-8 rounded-md text-[13px] font-medium transition-colors duration-150',
            focusRing,
            value === i.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {i.label}
        </button>
      ))}
    </div>
  )
}

function Subtitles({ value, onChange, available }: { value: SubtitleOptions; onChange: (s: SubtitleOptions) => void; available?: string[] }): React.JSX.Element {
  const set = (patch: Partial<SubtitleOptions>): void => onChange({ ...value, ...patch })
  const toggleLang = (l: string): void => set({ langs: value.langs.includes(l) ? value.langs.filter((x) => x !== l) : [...value.langs, l] })
  return (
    <section className="space-y-2.5">
      <label className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium">Subtitles</span>
        <Switch checked={value.enabled} onCheckedChange={(enabled) => set({ enabled })} aria-label="Download subtitles" />
      </label>
      {value.enabled && (
        <div className="space-y-3 rounded-lg border p-3">
          {available ? (
            available.length ? (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Subtitle languages">
                {available.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={value.langs.includes(l)}
                    onClick={() => toggleLang(l)}
                    className={cn(
                      'h-7 rounded-full border px-2.5 text-[12px] font-medium transition-colors duration-150',
                      focusRing,
                      value.langs.includes(l) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-muted-foreground">This video lists no subtitles. Auto-generated ones may still be available.</p>
            )
          ) : (
            <label className="block space-y-1">
              <span className="text-[12px] text-muted-foreground">Languages (comma-separated codes)</span>
              <Input
                className="h-8"
                defaultValue={value.langs.join(', ')}
                onBlur={(e) => set({ langs: e.target.value.split(',').map((s) => s.trim()).filter((s) => /^[\w.*-]{1,32}$/.test(s)) })}
                spellCheck={false}
              />
            </label>
          )}
          <label className="flex items-center justify-between gap-3 text-[13px]">
            Include auto-generated
            <Switch checked={value.includeAuto} onCheckedChange={(includeAuto) => set({ includeAuto })} />
          </label>
          <Segmented
            label="Subtitle output"
            value={value.embed ? 'embed' : 'file'}
            onChange={(v) => set({ embed: v === 'embed' })}
            items={[
              { value: 'embed', label: 'Embed in video' },
              { value: 'file', label: 'Save .srt file' }
            ]}
          />
        </div>
      )}
    </section>
  )
}

export function OptionsPanel(props: Props): React.JSX.Element {
  const { options, onChange, heights, presets, onSavePreset, audioSizes = {}, durationSec, subtitleLangs, showSizes = true } = props
  const [naming, setNaming] = useState<string | null>(null)
  const size = (n?: number): string | undefined => (!showSizes ? undefined : n === undefined ? '—' : `~${formatBytes(n)}`)
  const set = (patch: Partial<DownloadOptions>): void => onChange({ ...options, ...patch })
  const current = matchPreset(options, presets)
  // maxHeight is a cap: 720 on a 480p-max video selects 480
  const shownHeight = options.maxHeight === null ? null : (heights.find((h) => h.height <= options.maxHeight!)?.height ?? null)
  const audio: { format: AudioFormat; kbps?: 128 | 192; label: string; bytes?: number }[] = [
    { format: 'm4a', label: 'M4A', bytes: audioSizes.m4a },
    { format: 'opus', label: 'Opus', bytes: audioSizes.opus },
    { format: 'mp3', kbps: 192, label: 'MP3 192 kbps', bytes: durationSec ? estimateMp3Size(durationSec, 192) : undefined },
    { format: 'mp3', kbps: 128, label: 'MP3 128 kbps', bytes: durationSec ? estimateMp3Size(durationSec, 128) : undefined }
  ]
  const audioChoice = (a: (typeof audio)[number]): React.JSX.Element => (
    <Choice
      key={a.label}
      selected={options.audioFormat === a.format && (a.format !== 'mp3' || options.mp3Kbps === a.kbps)}
      onSelect={() => set({ audioFormat: a.format, ...(a.kbps && { mp3Kbps: a.kbps }) })}
      label={a.label}
      detail={size(a.bytes)}
    />
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Select value={current?.id ?? 'custom'} onValueChange={(id) => id !== 'custom' && onChange(presets.find((p) => p.id === id)!.options)}>
          <SelectTrigger className="h-9 flex-1" aria-label="Preset">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
            {!current && <SelectItem value="custom">Custom</SelectItem>}
          </SelectContent>
        </Select>
        {naming === null ? (
          <Button variant="outline" size="sm" className="h-9" disabled={!!current} onClick={() => setNaming('')}>
            <BookmarkPlus aria-hidden /> Save preset
          </Button>
        ) : (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              if (naming.trim()) onSavePreset(naming.trim().slice(0, 60))
              setNaming(null)
            }}
          >
            <Input autoFocus className="h-9 w-32" placeholder="Preset name" value={naming} onChange={(e) => setNaming(e.target.value)} onBlur={() => !naming && setNaming(null)} />
            <Button type="submit" size="sm" className="h-9">
              Save
            </Button>
          </form>
        )}
      </div>

      <Tabs value={options.mode} onValueChange={(v) => set({ mode: v as DownloadOptions['mode'] })}>
        <TabsList className="w-full">
          <TabsTrigger value="video">Video</TabsTrigger>
          <TabsTrigger value="audio">Audio only</TabsTrigger>
        </TabsList>
      </Tabs>

      {options.mode === 'video' ? (
        <>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">{showSizes ? 'Quality' : 'Quality (for every video — or the best below it)'}</h3>
            <div role="radiogroup" aria-label="Quality" className="space-y-1">
              <Choice selected={shownHeight === null} onSelect={() => set({ maxHeight: null })} label="Best available" detail={size(heights[0]?.size)} />
              {heights.map((h) => (
                <Choice key={h.height} selected={shownHeight === h.height} onSelect={() => set({ maxHeight: h.height })} label={`${h.height}p`} detail={size(h.size)} />
              ))}
            </div>
          </section>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">Format</h3>
            <Segmented<Container>
              label="Format"
              value={options.container}
              onChange={(container) => set({ container })}
              items={(['mkv', 'mp4', 'webm'] as Container[]).map((c) => ({ value: c, label: c.toUpperCase() }))}
            />
            {options.container === 'mp4' && (options.maxHeight === null || options.maxHeight > 1080) && (
              <p className="text-[12px] text-muted-foreground">Above 1080p YouTube only offers VP9/AV1 — some older devices can&apos;t play it.</p>
            )}
          </section>
          <Subtitles value={options.subtitles} onChange={(subtitles) => set({ subtitles })} available={subtitleLangs} />
        </>
      ) : (
        <>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">Original quality — no conversion</h3>
            <div role="radiogroup" aria-label="Original audio" className="space-y-1">
              {audio.slice(0, 2).map(audioChoice)}
            </div>
          </section>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">Converted — for older players</h3>
            <div role="radiogroup" aria-label="Converted audio" className="space-y-1">
              {audio.slice(2).map(audioChoice)}
            </div>
          </section>
        </>
      )}

      <section className="space-y-1.5">
        <h3 className="text-[12px] font-medium text-muted-foreground">Sponsor segments (SponsorBlock)</h3>
        <Segmented<SponsorBlockMode>
          label="Sponsor segments"
          value={options.sponsorBlock ?? 'off'}
          onChange={(sponsorBlock) => set({ sponsorBlock })}
          items={[
            { value: 'off', label: 'Off' },
            { value: 'mark', label: 'Mark as chapters' },
            { value: 'remove', label: 'Cut sponsors' }
          ]}
        />
        {options.sponsorBlock === 'mark' && (
          <p className="text-[12px] text-muted-foreground">Sponsor reads, intros and similar parts become chapters you can skip. Nothing is removed.</p>
        )}
        {options.sponsorBlock === 'remove' && (
          <p className="text-[12px] text-muted-foreground">
            Cuts paid sponsor reads out of the file. Other parts are kept. Cuts come from viewers&apos; marks and can be off by a second.
          </p>
        )}
      </section>
    </div>
  )
}
