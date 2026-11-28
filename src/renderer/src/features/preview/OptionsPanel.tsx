import { useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { Segmented } from '@/components/Segmented'
import { useTranslation } from 'react-i18next'
import type {
  AudioFormat,
  Container,
  DownloadOptions,
  HeightOption,
  Preset,
  SponsorBlockMode,
  SubtitleOptions
} from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { presetName } from '@/i18n'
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

/** One row in a list of qualities; the list around it is the radio group. */
function Choice({
  value,
  label,
  hint,
  detail
}: {
  value: string
  label: string
  hint?: string
  detail?: string
}): React.JSX.Element {
  return (
    <RadioGroup.Item
      value={value}
      className={cn(
        'group flex h-9 w-full items-center gap-3 rounded-md border border-transparent px-3 text-start text-[13px] transition-colors duration-150 hover:bg-muted data-[state=checked]:border-primary data-[state=checked]:bg-primary/5',
        focusRing
      )}
    >
      <span
        aria-hidden
        className="flex size-4 items-center justify-center rounded-full border border-input group-data-[state=checked]:border-primary"
      >
        <RadioGroup.Indicator className="size-2 rounded-full bg-primary" />
      </span>
      <span className="font-medium">{label}</span>
      {hint && <span className="text-[12px] text-muted-foreground">{hint}</span>}
      {detail && (
        <span className="ms-auto text-[12px] text-muted-foreground tabular-nums" dir="ltr">
          {detail}
        </span>
      )}
    </RadioGroup.Item>
  )
}

function Subtitles({
  value,
  onChange,
  available
}: {
  value: SubtitleOptions
  onChange: (s: SubtitleOptions) => void
  available?: string[]
}): React.JSX.Element {
  const { t } = useTranslation()
  const set = (patch: Partial<SubtitleOptions>): void => onChange({ ...value, ...patch })
  const toggleLang = (l: string): void =>
    set({
      langs: value.langs.includes(l) ? value.langs.filter((x) => x !== l) : [...value.langs, l]
    })
  return (
    <section className="space-y-2.5">
      <label className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium">{t('options.subtitles')}</span>
        <Switch
          checked={value.enabled}
          onCheckedChange={(enabled) => set({ enabled })}
          aria-label={t('options.downloadSubs')}
        />
      </label>
      {value.enabled && (
        <div className="space-y-3 rounded-lg border p-3">
          {available ? (
            available.length ? (
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={t('options.subLangs')}
              >
                {available.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={value.langs.includes(l)}
                    onClick={() => toggleLang(l)}
                    className={cn(
                      'h-7 rounded-full border px-2.5 text-[12px] font-medium transition-colors duration-150',
                      focusRing,
                      value.langs.includes(l)
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-muted-foreground">{t('options.noSubs')}</p>
            )
          ) : (
            <label className="block space-y-1">
              <span className="text-[12px] text-muted-foreground">{t('options.subLangCodes')}</span>
              <Input
                className="h-8"
                dir="ltr"
                defaultValue={value.langs.join(', ')}
                onBlur={(e) =>
                  set({
                    langs: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter((s) => /^[\w.*-]{1,32}$/.test(s))
                  })
                }
                spellCheck={false}
              />
            </label>
          )}
          <label className="flex items-center justify-between gap-3 text-[13px]">
            {t('options.includeAuto')}
            <Switch
              checked={value.includeAuto}
              onCheckedChange={(includeAuto) => set({ includeAuto })}
            />
          </label>
          <Segmented
            fill
            label={t('options.subOutput')}
            value={value.embed ? 'embed' : 'file'}
            onChange={(v) => set({ embed: v === 'embed' })}
            items={[
              { value: 'embed', label: t('options.embed') },
              { value: 'file', label: t('options.saveSrt') }
            ]}
          />
        </div>
      )}
    </section>
  )
}

export function OptionsPanel(props: Props): React.JSX.Element {
  const {
    options,
    onChange,
    heights,
    presets,
    onSavePreset,
    audioSizes = {},
    durationSec,
    subtitleLangs,
    showSizes = true
  } = props
  const { t } = useTranslation()
  const [naming, setNaming] = useState<string | null>(null)
  const size = (n?: number): string | undefined =>
    !showSizes ? undefined : n === undefined ? '—' : `~${formatBytes(n)}`
  const set = (patch: Partial<DownloadOptions>): void => onChange({ ...options, ...patch })
  const current = matchPreset(options, presets)
  // maxHeight is a cap: 720 on a 480p-max video selects 480
  const shownHeight =
    options.maxHeight === null
      ? null
      : (heights.find((h) => h.height <= options.maxHeight!)?.height ?? null)
  const audio: { format: AudioFormat; kbps?: 128 | 192; label: string; bytes?: number }[] = [
    { format: 'm4a', label: 'M4A', bytes: audioSizes.m4a },
    { format: 'opus', label: 'Opus', bytes: audioSizes.opus },
    {
      format: 'mp3',
      kbps: 192,
      label: 'MP3 192 kbps',
      bytes: durationSec ? estimateMp3Size(durationSec, 192) : undefined
    },
    {
      format: 'mp3',
      kbps: 128,
      label: 'MP3 128 kbps',
      bytes: durationSec ? estimateMp3Size(durationSec, 128) : undefined
    }
  ]
  const chosenAudio = audio.find(
    (a) => options.audioFormat === a.format && (a.format !== 'mp3' || options.mp3Kbps === a.kbps)
  )?.label
  const audioGroup = (list: typeof audio, label: string): React.JSX.Element => (
    <RadioGroup.Root
      aria-label={label}
      className="space-y-1"
      value={chosenAudio ?? ''}
      onValueChange={(v) => {
        const a = list.find((x) => x.label === v)!
        set({ audioFormat: a.format, ...(a.kbps && { mp3Kbps: a.kbps }) })
      }}
    >
      {list.map((a) => (
        <Choice key={a.label} value={a.label} label={a.label} detail={size(a.bytes)} />
      ))}
    </RadioGroup.Root>
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Select
          value={current?.id ?? 'custom'}
          onValueChange={(id) =>
            id !== 'custom' && onChange(presets.find((p) => p.id === id)!.options)
          }
        >
          <SelectTrigger className="h-9 flex-1" aria-label={t('options.preset')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {presetName(p)}
              </SelectItem>
            ))}
            {!current && <SelectItem value="custom">{t('options.custom')}</SelectItem>}
          </SelectContent>
        </Select>
        {naming === null ? (
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            disabled={!!current}
            onClick={() => setNaming('')}
          >
            <BookmarkPlus aria-hidden /> {t('options.savePreset')}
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
            <Input
              autoFocus
              className="h-9 w-32"
              placeholder={t('options.presetName')}
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              onBlur={() => !naming && setNaming(null)}
            />
            <Button type="submit" size="sm" className="h-9">
              {t('options.save')}
            </Button>
          </form>
        )}
      </div>

      <Tabs value={options.mode} onValueChange={(v) => set({ mode: v as DownloadOptions['mode'] })}>
        <TabsList className="w-full">
          <TabsTrigger value="video">{t('options.video')}</TabsTrigger>
          <TabsTrigger value="audio">{t('options.audio')}</TabsTrigger>
        </TabsList>
      </Tabs>

      {options.mode === 'video' ? (
        <>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">
              {showSizes ? t('options.quality') : t('options.qualityPlaylist')}
            </h3>
            <RadioGroup.Root
              aria-label={t('options.quality')}
              className="space-y-1"
              value={String(shownHeight)}
              onValueChange={(v) => set({ maxHeight: v === 'null' ? null : Number(v) })}
            >
              <Choice value="null" label={t('options.best')} detail={size(heights[0]?.size)} />
              {heights.map((h) => (
                <Choice
                  key={h.height}
                  value={String(h.height)}
                  label={`${h.height}p`}
                  detail={size(h.size)}
                />
              ))}
            </RadioGroup.Root>
          </section>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">{t('options.format')}</h3>
            <Segmented<Container>
              fill
              label={t('options.format')}
              value={options.container}
              onChange={(container) => set({ container })}
              items={(['mkv', 'mp4', 'webm'] as Container[]).map((c) => ({
                value: c,
                label: c.toUpperCase()
              }))}
            />
            {options.container === 'mp4' &&
              (options.maxHeight === null || options.maxHeight > 1080) && (
                <p className="text-[12px] text-muted-foreground">{t('options.mp4Note')}</p>
              )}
          </section>
          <Subtitles
            value={options.subtitles}
            onChange={(subtitles) => set({ subtitles })}
            available={subtitleLangs}
          />
        </>
      ) : (
        <>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">
              {t('options.original')}
            </h3>
            {audioGroup(audio.slice(0, 2), t('options.originalAudio'))}
          </section>
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-medium text-muted-foreground">
              {t('options.converted')}
            </h3>
            {audioGroup(audio.slice(2), t('options.convertedAudio'))}
          </section>
        </>
      )}

      <section className="space-y-1.5">
        <h3 className="text-[12px] font-medium text-muted-foreground">{t('options.sponsor')}</h3>
        <Segmented<SponsorBlockMode>
          fill
          label={t('options.sponsor')}
          value={options.sponsorBlock ?? 'off'}
          onChange={(sponsorBlock) => set({ sponsorBlock })}
          items={[
            { value: 'off', label: t('options.sponsorOff') },
            { value: 'mark', label: t('options.sponsorMark') },
            { value: 'remove', label: t('options.sponsorRemove') }
          ]}
        />
        {options.sponsorBlock === 'mark' && (
          <p className="text-[12px] text-muted-foreground">{t('options.sponsorMarkHint')}</p>
        )}
        {options.sponsorBlock === 'remove' && (
          <p className="text-[12px] text-muted-foreground">{t('options.sponsorRemoveHint')}</p>
        )}
      </section>
    </div>
  )
}
