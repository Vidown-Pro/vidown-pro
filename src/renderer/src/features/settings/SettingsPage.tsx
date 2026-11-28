import { useState } from 'react'
import { FolderOpen, Loader2, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AppState, Settings } from '@shared/types'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { presetName } from '@/i18n'
import { useBrowserSeen } from '@/lib/browser'
import { BrowserSetupButtons } from './BrowserSetup'
import { saveSettings } from '@/lib/store'
import { errorMessage } from '@/lib/utils'
import { formatBytes, ltr } from '@/lib/format'
import { Segmented } from '@/components/Segmented'
import { Input } from '@/components/ui/input'

function save(patch: Partial<Settings>): void {
  saveSettings(patch).catch((e) => toast.error(errorMessage(e)))
}

function Row({
  title,
  hint,
  children
}: {
  title: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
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

function Section({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="space-y-1">
      <h2 className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      <div className="divide-y rounded-lg border bg-card px-4">{children}</div>
    </section>
  )
}

export function SettingsPage({ state }: { state: AppState }): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const s = state.settings
  const tools = state.status.tools
  const [updating, setUpdating] = useState(false)
  const seenAt = useBrowserSeen()

  const chooseFolder = async (key: 'downloadDir' | 'fileDownloadDir'): Promise<void> => {
    const dir = await window.api.chooseFolder()
    if (dir) save({ [key]: dir })
  }
  const updateYtDlp = async (): Promise<void> => {
    setUpdating(true)
    try {
      const r = await window.api.updateYtDlp()
      if (r.ok)
        toast.success(
          r.version === tools.ytdlp
            ? t('settings.upToDate', { version: r.version })
            : t('settings.updated', { version: r.version })
        )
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
        <h1 className="text-lg font-semibold tracking-tight">{t('settings.title')}</h1>

        <Section title={t('settings.downloads')}>
          <Row title={t('settings.folder')} hint={s.downloadDir}>
            <Button variant="outline" size="sm" onClick={() => void chooseFolder('downloadDir')}>
              <FolderOpen aria-hidden /> {t('settings.change')}
            </Button>
          </Row>
          <Row title={t('settings.defaultPreset')} hint={t('settings.defaultPresetHint')}>
            <Select
              value={s.defaultPresetId}
              onValueChange={(id) => {
                const preset = s.presets.find((p) => p.id === id)
                if (preset) save({ defaultPresetId: id, lastOptions: preset.options })
              }}
            >
              <SelectTrigger className="h-8 w-48" aria-label={t('settings.defaultPreset')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {s.presets.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {presetName(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row title={t('settings.simultaneous')} hint={t('settings.simultaneousHint')}>
            <Segmented
              label={t('settings.simultaneous')}
              value={s.maxConcurrent}
              onChange={(maxConcurrent) => save({ maxConcurrent })}
              items={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
            />
          </Row>
          <Row title={t('settings.speed')} hint={t('settings.speedHint')}>
            <Select
              value={String(s.speedLimitKBps)}
              onValueChange={(v) => save({ speedLimitKBps: Number(v) })}
            >
              <SelectTrigger className="h-8 w-32" aria-label={t('settings.speed')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 256, 512, 1024, 2048, 5120, 10240].map((k) => (
                  <SelectItem key={k} value={String(k)}>
                    {k === 0
                      ? t('settings.unlimited')
                      : k < 1024
                        ? `${k} KB/s`
                        : `${k / 1024} MB/s`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row title={t('settings.playlistFolders')} hint={t('settings.playlistFoldersHint')}>
            <Switch
              checked={s.playlistSubfolder}
              onCheckedChange={(playlistSubfolder) => save({ playlistSubfolder })}
              aria-label={t('settings.playlistFolders')}
            />
          </Row>
          <Row title={t('settings.numberFiles')} hint={t('settings.numberFilesHint')}>
            <Switch
              checked={s.numberPlaylistFiles}
              onCheckedChange={(numberPlaylistFiles) => save({ numberPlaylistFiles })}
              aria-label={t('settings.numberFiles')}
            />
          </Row>
          <Row title={t('settings.retries')} hint={t('settings.retriesHint')}>
            <Select
              value={String(s.autoRetries)}
              onValueChange={(v) => save({ autoRetries: Number(v) })}
            >
              <SelectTrigger className="h-8 w-24" aria-label={t('settings.retries')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2, 3, 5, 10].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n === 0 ? t('settings.off') : n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </Section>

        <Section title={t('settings.files')}>
          <Row title={t('settings.fileFolder')} hint={s.fileDownloadDir}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void chooseFolder('fileDownloadDir')}
            >
              <FolderOpen aria-hidden /> {t('settings.change')}
            </Button>
          </Row>
          <Row title={t('settings.connections')} hint={t('settings.connectionsHint')}>
            <Segmented
              label={t('settings.connections')}
              value={s.fileConnections}
              onChange={(fileConnections) => save({ fileConnections })}
              items={[1, 2, 4, 8, 16].map((n) => ({ value: n, label: String(n) }))}
            />
          </Row>
        </Section>

        <Section title={t('settings.scheduleSection')}>
          <Row title={t('settings.schedule')} hint={t('settings.scheduleHint')}>
            <Switch
              checked={s.scheduleEnabled}
              onCheckedChange={(scheduleEnabled) => save({ scheduleEnabled })}
              aria-label={t('settings.schedule')}
            />
          </Row>
          <Row title={t('settings.hours')} hint={t('settings.hoursHint')}>
            <div className="flex items-center gap-2" dir="ltr">
              {(['scheduleFrom', 'scheduleTo'] as const).map((key) => (
                <Input
                  key={key}
                  type="time"
                  className="h-8 w-28"
                  aria-label={t(`settings.${key}`)}
                  disabled={!s.scheduleEnabled}
                  value={s[key]}
                  // an incomplete time reads as empty: keep the last whole one
                  onChange={(e) => e.target.value && save({ [key]: e.target.value })}
                />
              ))}
            </div>
          </Row>
          <Row title={t('settings.metered')} hint={t('settings.meteredHint')}>
            <Switch
              checked={s.pauseOnMetered}
              onCheckedChange={(pauseOnMetered) => save({ pauseOnMetered })}
              aria-label={t('settings.metered')}
            />
          </Row>
          <Row title={t('settings.usage')} hint={t('settings.usageHint')}>
            <p className="text-end text-[12px] text-muted-foreground tabular-nums">
              {t('settings.usageToday', { size: ltr(formatBytes(state.status.usage?.today ?? 0)) })}
              <br />
              {t('settings.usageMonth', { size: ltr(formatBytes(state.status.usage?.month ?? 0)) })}
            </p>
          </Row>
        </Section>

        <Section title={t('browser.section')}>
          <Row title={t('browser.capture')} hint={t('browser.captureHint')}>
            <Switch
              checked={s.captureBrowserDownloads}
              onCheckedChange={(captureBrowserDownloads) => save({ captureBrowserDownloads })}
              aria-label={t('browser.capture')}
            />
          </Row>
          <Row
            title={t('browser.extension')}
            hint={
              seenAt
                ? t('browser.connected', { when: new Date(seenAt).toLocaleString(i18n.language) })
                : t('browser.notSetUp')
            }
          >
            <BrowserSetupButtons />
          </Row>
        </Section>

        <Section title={t('settings.appearance')}>
          <Row title={t('settings.language')}>
            <Segmented
              label={t('settings.language')}
              value={s.language}
              onChange={(language) => save({ language })}
              items={[
                { value: 'en', label: 'English' },
                { value: 'ar', label: 'العربية' }
              ]}
            />
          </Row>
          <Row title={t('settings.theme')}>
            <Segmented
              label={t('settings.theme')}
              value={s.theme}
              onChange={(theme) => save({ theme })}
              items={[
                { value: 'system', label: t('settings.system') },
                { value: 'light', label: t('settings.light') },
                { value: 'dark', label: t('settings.dark') }
              ]}
            />
          </Row>
          <Row title={t('settings.tray')} hint={t('settings.trayHint')}>
            <Switch
              checked={s.closeToTray}
              onCheckedChange={(closeToTray) => save({ closeToTray })}
              aria-label={t('settings.tray')}
            />
          </Row>
          <Row title={t('settings.clipboard')} hint={t('settings.clipboardHint')}>
            <Switch
              checked={s.watchClipboard}
              onCheckedChange={(watchClipboard) => save({ watchClipboard })}
              aria-label={t('settings.clipboard')}
            />
          </Row>
          <Row title={t('settings.notifications')} hint={t('settings.notificationsHint')}>
            <Switch
              checked={s.notifications}
              onCheckedChange={(notifications) => save({ notifications })}
              aria-label={t('settings.notifications')}
            />
          </Row>
        </Section>

        <Section title={t('settings.tools')}>
          <Row
            title="yt-dlp"
            hint={
              tools.ytdlp
                ? t('settings.ytdlpHint', { version: tools.ytdlp })
                : t('settings.checkingVersion')
            }
          >
            <Button variant="outline" size="sm" disabled={updating} onClick={updateYtDlp}>
              {updating ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : (
                <RefreshCw aria-hidden />
              )}
              {updating ? t('settings.updating') : t('settings.updateYtDlp')}
            </Button>
          </Row>
          <Row title="FFmpeg" hint={t('settings.ffmpegHint')}>
            <span className="text-[12px] text-muted-foreground tabular-nums" dir="ltr">
              {tools.ffmpeg ?? '—'}
            </span>
          </Row>
          <Row title="Deno" hint={t('settings.denoHint')}>
            <span className="text-[12px] text-muted-foreground tabular-nums" dir="ltr">
              {tools.deno ?? '—'}
            </span>
          </Row>
        </Section>
      </div>
    </div>
  )
}
