import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, History as HistoryIcon, RefreshCw, RotateCcw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { AppState, History } from '@shared/types'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { checkForNew } from '@/lib/playlist'
import { errorMessage } from '@/lib/utils'

const SHOWN = 200 // enough to scroll; search finds the rest

const matches = (query: string, ...texts: (string | undefined)[]): boolean =>
  texts.some((t) => t?.toLocaleLowerCase().includes(query))

/** Everything downloaded before, whether or not it is still in the download list. */
export function HistoryPage({
  state,
  onAdd
}: {
  state: AppState
  onAdd: (url: string) => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const [history, setHistory] = useState<History | null>(null)
  const [query, setQuery] = useState('')
  const [clearing, setClearing] = useState(false)
  const done = state.jobs.filter((j) => j.status === 'completed').length

  const load = useCallback(() => {
    window.api.getHistory().then(
      // a fresh object each time: the app hands over its own lists
      (h) => setHistory({ entries: [...h.entries], playlists: [...h.playlists] }),
      (e) => toast.error(errorMessage(e))
    )
  }, [])
  // again whenever something finishes while this page is open
  useEffect(load, [load, done])

  const remove = (ids?: string[]): void => {
    window.api.removeHistory(ids).then(load, (e) => toast.error(errorMessage(e)))
  }
  const reveal = async (id: string): Promise<void> => {
    if (!(await window.api.revealHistory(id))) toast.info(t('job.fileMissing'))
  }

  const q = query.trim().toLocaleLowerCase()
  const entries = [...(history?.entries ?? [])]
    .sort((a, b) => b.finishedAt - a.finishedAt)
    .filter((e) => !q || matches(q, e.title, e.filePath, e.url))
  const playlists = (history?.playlists ?? []).filter(
    (p) => !q || matches(q, p.group.title, p.group.uploader)
  )

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-5 pt-5 pb-4">
        <h1 className="me-auto text-lg font-semibold tracking-tight">{t('history.title')}</h1>
        <div className="relative w-64">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={t('history.search')}
            placeholder={t('history.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 ps-8 text-[13px]"
            dir="auto"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!history?.entries.length}
          onClick={() => setClearing(true)}
        >
          {t('history.clear')}
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {history && !entries.length && !playlists.length ? (
          <EmptyState
            icon={HistoryIcon}
            title={q ? t('downloads.nothingTitle') : t('history.empty')}
            hint={q ? t('downloads.noMatch', { query: query.trim() }) : t('history.emptyHint')}
          />
        ) : (
          <div className="space-y-5">
            {playlists.length > 0 && (
              <section className="space-y-1">
                <h2 className="text-[12px] font-semibold text-muted-foreground">
                  {t('history.playlists')}
                </h2>
                <ul className="divide-y rounded-lg border bg-card">
                  {playlists.map((p) => (
                    <li key={p.group.id} className="flex items-center gap-3 px-3 py-2">
                      <p className="min-w-0 flex-1 truncate text-[13px] font-medium">
                        <span dir="auto">{p.group.title}</span>
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void checkForNew(p.group.id)}
                      >
                        <RefreshCw aria-hidden /> {t('group.checkNew')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {entries.length > 0 && (
              <section className="space-y-1">
                <h2 className="text-[12px] font-semibold text-muted-foreground">
                  {t('history.downloads', { n: entries.length })}
                </h2>
                <ul className="divide-y rounded-lg border bg-card">
                  {entries.slice(0, SHOWN).map((e) => (
                    <li key={e.id} className="flex items-center gap-1 px-3 py-2">
                      <div className="me-2 min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium" title={e.title}>
                          <span dir="auto">{e.title}</span>
                        </p>
                        <p className="truncate text-[12px] text-muted-foreground">
                          {new Date(e.finishedAt).toLocaleString(i18n.language, {
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          })}
                          {e.filePath && (
                            <>
                              {' · '}
                              <span dir="ltr">{e.filePath.split(/[\\/]/).pop()}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('job.showInFolder')}
                        title={t('job.showInFolder')}
                        onClick={() => void reveal(e.id)}
                      >
                        <FolderOpen />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('history.again')}
                        title={t('history.again')}
                        onClick={() => onAdd(e.url)}
                      >
                        <RotateCcw />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('history.remove')}
                        title={t('history.remove')}
                        onClick={() => remove([e.id])}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                </ul>
                {entries.length > SHOWN && (
                  <p className="text-[12px] text-muted-foreground">
                    {t('history.showing', { shown: SHOWN, n: entries.length })}
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={clearing}
        title={t('history.clearTitle')}
        body={t('history.clearBody')}
        keep={t('actions.cancel')}
        confirm={t('history.clear')}
        onConfirm={() => remove()}
        onClose={() => setClearing(false)}
      />
    </div>
  )
}
