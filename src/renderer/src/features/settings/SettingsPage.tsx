import { useState } from 'react'
import { FolderOpen, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { AppState, Settings } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { saveSettings } from '@/lib/store'
import { cn, errorMessage } from '@/lib/utils'

function save(patch: Partial<Settings>): void {
  saveSettings(patch).catch((e) => toast.error(errorMessage(e)))
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="min-w-0 space-y-0.5">
        <p className="text-[13px] font-medium">{title}</p>
        {hint && <p className="text-[12px] text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="space-y-1">
      <h2 className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      <div className="divide-y rounded-lg border bg-card px-4">{children}</div>
    </section>
  )
}

function Segmented<T extends string | number>({ value, items, onChange, label }: { value: T; items: { value: T; label: string }[]; onChange: (v: T) => void; label: string }): React.JSX.Element {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-muted p-1">
      {items.map((i) => (
        <button
          key={String(i.value)}
          type="button"
          role="radio"
          aria-checked={value === i.value}
          onClick={() => onChange(i.value)}
          className={cn(
            'h-7 min-w-9 rounded-md px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            value === i.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {i.label}
        </button>
      ))}
    </div>
  )
}

export function SettingsPage({ state }: { state: AppState }): React.JSX.Element {
  const s = state.settings
  const tools = state.status.tools
  const [updating, setUpdating] = useState(false)

  const chooseFolder = async (): Promise<void> => {
    const dir = await window.api.chooseFolder()
    if (dir) save({ downloadDir: dir })
  }
  const updateYtDlp = async (): Promise<void> => {
    setUpdating(true)
    try {
      const r = await window.api.updateYtDlp()
      if (r.ok) toast.success(r.version === tools.ytdlp ? `yt-dlp is up to date (${r.version})` : `yt-dlp updated to ${r.version}`)
      else toast.error(r.message)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setUpdating(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-6 py-6">
        <h1 className="text-lg font-semibold tracking-tight">Settings</h1>

        <Section title="Downloads">
          <Row title="Download folder" hint={s.downloadDir}>
            <Button variant="outline" size="sm" onClick={chooseFolder}>
              <FolderOpen aria-hidden /> Change…
            </Button>
          </Row>
          <Row title="Default preset" hint="Used until you pick something else; your last choice is remembered.">
            <Select
              value={s.defaultPresetId}
              onValueChange={(id) => {
                const preset = s.presets.find((p) => p.id === id)
                if (preset) save({ defaultPresetId: id, lastOptions: preset.options })
              }}
            >
              <SelectTrigger className="h-8 w-48" aria-label="Default preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {s.presets.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row title="Simultaneous downloads" hint="More than 2–3 at once can make YouTube ask whether you're a bot.">
            <Segmented label="Simultaneous downloads" value={s.maxConcurrent} onChange={(maxConcurrent) => save({ maxConcurrent })} items={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} />
          </Row>
          <Row title="Speed limit" hint="Total for all downloads, shared between them. Applies to downloads that start or resume after a change.">
            <Select value={String(s.speedLimitKBps)} onValueChange={(v) => save({ speedLimitKBps: Number(v) })}>
              <SelectTrigger className="h-8 w-32" aria-label="Speed limit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 256, 512, 1024, 2048, 5120, 10240].map((k) => (
                  <SelectItem key={k} value={String(k)}>
                    {k === 0 ? 'Unlimited' : k < 1024 ? `${k} KB/s` : `${k / 1024} MB/s`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row title="Playlist folders" hint="Save each playlist in its own folder.">
            <Switch checked={s.playlistSubfolder} onCheckedChange={(playlistSubfolder) => save({ playlistSubfolder })} aria-label="Playlist folders" />
          </Row>
          <Row title="Number playlist files" hint="Name playlist videos “01 - Title”, so folders keep the playlist's order.">
            <Switch checked={s.numberPlaylistFiles} onCheckedChange={(numberPlaylistFiles) => save({ numberPlaylistFiles })} aria-label="Number playlist files" />
          </Row>
          <Row title="Automatic retries" hint="How many times to retry after a network problem.">
            <Select value={String(s.autoRetries)} onValueChange={(v) => save({ autoRetries: Number(v) })}>
              <SelectTrigger className="h-8 w-24" aria-label="Automatic retries">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2, 3, 5, 10].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n === 0 ? 'Off' : n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </Section>

        <Section title="Appearance & alerts">
          <Row title="Theme">
            <Segmented
              label="Theme"
              value={s.theme}
              onChange={(theme) => save({ theme })}
              items={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' }
              ]}
            />
          </Row>
          <Row title="Keep running in the tray" hint="Closing the window keeps downloads going; open or quit the app from the tray icon.">
            <Switch checked={s.closeToTray} onCheckedChange={(closeToTray) => save({ closeToTray })} aria-label="Keep running in the tray" />
          </Row>
          <Row title="Detect copied links" hint="When you switch to the app with a YouTube link copied, offer to add it.">
            <Switch checked={s.watchClipboard} onCheckedChange={(watchClipboard) => save({ watchClipboard })} aria-label="Detect copied links" />
          </Row>
          <Row title="Notifications" hint="When a download or playlist finishes or fails, while the app is in the background.">
            <Switch checked={s.notifications} onCheckedChange={(notifications) => save({ notifications })} aria-label="Notifications" />
          </Row>
        </Section>

        <Section title="Tools">
          <Row title="yt-dlp" hint={tools.ytdlp ? `Version ${tools.ytdlp}. Update it when YouTube downloads start failing.` : 'Checking version…'}>
            <Button variant="outline" size="sm" disabled={updating} onClick={updateYtDlp}>
              {updating ? <Loader2 aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
              {updating ? 'Updating…' : 'Update yt-dlp'}
            </Button>
          </Row>
          <Row title="FFmpeg" hint="Merges video and audio, converts audio.">
            <span className="text-[12px] text-muted-foreground tabular-nums">{tools.ffmpeg ?? '—'}</span>
          </Row>
          <Row title="Deno" hint="Solves YouTube's JavaScript challenges.">
            <span className="text-[12px] text-muted-foreground tabular-nums">{tools.deno ?? '—'}</span>
          </Row>
        </Section>
      </div>
    </div>
  )
}
