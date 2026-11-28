import { useTranslation } from 'react-i18next'
import type { PlaylistPreview as Playlist } from '@shared/types'
import { Thumbnail } from '@/components/Thumbnail'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { formatDuration } from '@/lib/format'

interface Props {
  playlist: Playlist
  selected: Set<string>
  onChange: (next: Set<string>) => void
}

export function PlaylistPreview({ playlist, selected, onChange }: Props): React.JSX.Element {
  const { t } = useTranslation()
  const total = playlist.entries.reduce((s, e) => s + (e.durationSec ?? 0), 0)
  const downloaded = playlist.entries.filter((e) => e.downloadedAt).length
  const toggle = (key: string, on: boolean): void => {
    const next = new Set(selected)
    if (on) next.add(key)
    else next.delete(key)
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Thumbnail
          src={playlist.thumbnail ?? playlist.entries[0]?.thumbnail}
          className="w-40 rounded-lg"
        />
        <div className="min-w-0 space-y-1">
          <h2 className="selectable line-clamp-3 text-[14px] leading-snug font-semibold" dir="auto">
            {playlist.title}
          </h2>
          <p className="text-[12px] text-muted-foreground">
            {[
              playlist.uploader,
              t('playlist.videos', { count: playlist.entries.length }),
              total > 0 && formatDuration(total)
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {downloaded > 0 && (
            <p className="text-[12px] text-success">
              {t('playlist.alreadyDownloaded', { count: downloaded })}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-muted-foreground">
          {t('playlist.selected', { selected: selected.size, total: playlist.entries.length })}
        </span>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onChange(new Set(playlist.entries.map((e) => e.key)))}
          >
            {t('playlist.selectAll')}
          </Button>
          <Button variant="ghost" size="xs" onClick={() => onChange(new Set())}>
            {t('playlist.deselectAll')}
          </Button>
        </div>
      </div>

      <ul
        className="max-h-72 space-y-0.5 overflow-y-auto rounded-lg border p-1"
        aria-label={t('playlist.listLabel')}
      >
        {playlist.entries.map((e, i) => (
          <li key={e.key}>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60">
              <Checkbox
                checked={selected.has(e.key)}
                onCheckedChange={(v) => toggle(e.key, v === true)}
                aria-label={e.title}
              />
              <span className="w-6 shrink-0 text-end text-[11px] text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              <Thumbnail src={e.thumbnail} className="w-16 rounded" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]" title={e.title}>
                  <span dir="auto">{e.title}</span>
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {e.durationSec !== undefined ? formatDuration(e.durationSec) : ''}
                </span>
              </span>
              {e.downloadedAt && (
                <span className="rounded-full bg-success/12 px-2 text-[11px] leading-5 text-success">
                  {t('playlist.downloaded')}
                </span>
              )}
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}
