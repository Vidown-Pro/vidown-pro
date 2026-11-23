import { ArrowDown, Maximize2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ProgressBar } from '@/components/ProgressBar'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/i18n'
import { formatBytes, percent } from '@/lib/format'
import { miniSummary } from '@/lib/mini'
import { useAppState } from '@/lib/store'
import { useResolvedTheme } from '@/lib/theme'
import logo from '@/assets/logo.png'

/** The always-on-top mini window (the "#mini" view of the same renderer). */
export function MiniApp(): React.JSX.Element {
  const { t } = useTranslation()
  const state = useAppState()
  useResolvedTheme(state?.settings.theme)
  useAppLanguage(state?.settings.language)
  const s = miniSummary(state?.jobs ?? [])

  return (
    <div className="flex h-full flex-col overflow-hidden border bg-background">
      {/* the header is the drag handle (the window has no frame); its buttons opt out */}
      <header className="flex h-10 shrink-0 items-center gap-2 border-b px-3 [-webkit-app-region:drag]">
        <img src={logo} alt="" draggable={false} className="size-5" />
        <span className="text-[13px] font-semibold">{t('app.name')}</span>
        <span
          className="ms-1 flex items-center gap-0.5 text-[12px] text-muted-foreground tabular-nums"
          dir="ltr"
        >
          <ArrowDown aria-hidden className="size-3.5" />
          {formatBytes(s.speed)}/s
        </span>
        <div className="ms-auto flex gap-0.5 [-webkit-app-region:no-drag]">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('mini.open')}
            onClick={() => window.api.windowAction('showMain')}
          >
            <Maximize2 />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('mini.close')}
            onClick={() => window.api.windowAction('closeMini')}
          >
            <X />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-hidden p-3">
        {s.rows.length ? (
          s.rows.map((j) => {
            const pct = percent(j.progress)
            return (
              <div key={j.id} className="space-y-1">
                <div className="flex items-baseline gap-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate font-medium" title={j.title} dir="auto">
                    {j.title}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {j.status === 'starting'
                      ? t('pill.starting')
                      : pct !== undefined
                        ? `${Math.round(pct)}%`
                        : formatBytes(j.progress?.downloaded ?? 0)}
                  </span>
                </div>
                <ProgressBar
                  value={j.status === 'starting' ? undefined : pct}
                  label={t('job.progress', { title: j.title })}
                />
              </div>
            )
          })
        ) : (
          <p className="pt-6 text-center text-[12px] text-muted-foreground">
            {s.queued ? t('mini.waiting', { count: s.queued }) : t('mini.none')}
          </p>
        )}
      </div>

      {(s.more > 0 || s.queued > 0) && s.rows.length > 0 && (
        <footer className="shrink-0 border-t px-3 py-1.5 text-[11px] text-muted-foreground tabular-nums">
          {[
            s.more && t('mini.more', { count: s.more }),
            s.queued && t('mini.queued', { count: s.queued })
          ]
            .filter(Boolean)
            .join(' · ')}
        </footer>
      )}
    </div>
  )
}
