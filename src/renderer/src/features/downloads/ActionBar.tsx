import { useState } from 'react'
import { ListX, Pause, PictureInPicture2, Play, Power, RotateCcw, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { BulkAction, Job, PowerAction } from '@shared/types'
import { ownsFile } from '@shared/jobs'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { selectionState } from '@/lib/selection'
import { errorMessage } from '@/lib/utils'

const PAUSABLE = ['queued', 'starting', 'downloading', 'processing']

function run(a: BulkAction, ids?: string[]): Promise<void> {
  return window.api.bulkAction(a, ids).catch((e) => void toast.error(errorMessage(e)))
}

const Divider = (): React.JSX.Element => <span aria-hidden className="h-5 w-px bg-border" />

/** What "Delete" is about to do, spelled out before it happens. */
function DeleteDialog({
  jobs,
  onClose
}: {
  jobs: Job[] | null
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const files = jobs?.filter(ownsFile).length ?? 0
  const unfinished =
    jobs?.filter((j) => j.status !== 'completed' && j.status !== 'cancelled').length ?? 0
  return (
    <ConfirmDialog
      open={!!jobs}
      title={t('actions.deleteTitle')}
      body={t('actions.deleteCount', { n: jobs?.length ?? 0 })}
      keep={t('actions.cancel')}
      confirm={
        <>
          <Trash2 aria-hidden /> {t('actions.delete')}
        </>
      }
      onConfirm={() =>
        void run(
          'deleteSelected',
          jobs!.map((j) => j.id)
        )
      }
      onClose={onClose}
    >
      <ul className="list-disc space-y-1.5 ps-5 text-sm">
        {files > 0 && <li>{t('actions.deleteFiles', { n: files })}</li>}
        {unfinished > 0 && <li>{t('actions.deleteUnfinished', { n: unfinished })}</li>}
        {jobs?.some((j) => j.alreadyExisted) && <li>{t('actions.deleteKept')}</li>}
      </ul>
    </ConfirmDialog>
  )
}

/** Sleep or shut down once everything has downloaded. Shown by its name only while armed. */
function WhenDone({ value }: { value: PowerAction }): React.JSX.Element {
  const { t } = useTranslation()
  const armed = value !== 'none'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={armed ? 'secondary' : 'ghost'}
          size={armed ? 'sm' : 'icon-sm'}
          className={armed ? 'text-primary' : undefined}
          aria-label={armed ? undefined : t('actions.whenDone')}
          title={t('actions.whenDone')}
        >
          <Power aria-hidden />
          {armed && t(`actions.armed_${value}`)}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('actions.whenDone')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(v) =>
            window.api.setWhenDone(v as PowerAction).catch((e) => toast.error(errorMessage(e)))
          }
        >
          {(['none', 'sleep', 'shutdown'] as const).map((a) => (
            <DropdownMenuRadioItem key={a} value={a}>
              {t(`actions.when_${a}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface Props {
  jobs: Job[]
  /** the downloads in the list right now: what "Select all" covers */
  visible: Job[]
  selected: Job[]
  onSelect: (ids: string[], on: boolean) => void
  whenDone: PowerAction
}

/** Every list-wide action in one row. With a selection they act on it, otherwise on everything. */
export function ActionBar(props: Props): React.JSX.Element {
  const { jobs, visible, selected, onSelect, whenDone } = props
  const { t } = useTranslation()
  const [deleting, setDeleting] = useState<Job[] | null>(null)
  const picked = selected.length > 0
  const scope = picked ? selected : jobs
  const ids = picked ? selected.map((j) => j.id) : undefined
  const has = (statuses: string[]): boolean => scope.some((j) => statuses.includes(j.status))
  const all = visible.map((j) => j.id)
  const state = selectionState(all, new Set(selected.map((j) => j.id)))

  return (
    <div
      role="group"
      aria-label={t('actions.label')}
      // the start padding lines the checkbox up with the ones on the rows below
      className="mx-2 mt-3 mb-1 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-[11px] py-2 shadow-xs"
    >
      <label className="flex h-8 min-w-32 items-center gap-3 text-[13px] font-medium">
        <Checkbox
          checked={state}
          disabled={!all.length}
          // from "some" the next click selects all, like a file manager
          onCheckedChange={() => onSelect(all, state !== true)}
        />
        <span className="tabular-nums" aria-live="polite">
          {picked ? t('actions.selected', { n: selected.length }) : t('actions.selectAll')}
        </span>
      </label>
      <Divider />
      <Button
        variant="secondary"
        size="sm"
        disabled={!has(PAUSABLE)}
        onClick={() => run('pauseAll', ids)}
      >
        <Pause aria-hidden /> {picked ? t('actions.pause') : t('actions.pauseAll')}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={!has(['paused', 'interrupted'])}
        onClick={() => run('resumeAll', ids)}
      >
        <Play aria-hidden className="rtl:-scale-x-100" />{' '}
        {picked ? t('actions.resume') : t('actions.resumeAll')}
      </Button>
      {has(['failed']) && (
        <Button variant="secondary" size="sm" onClick={() => run('retryFailed', ids)}>
          <RotateCcw aria-hidden /> {t('actions.retryFailed')}
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        disabled={!has(['completed'])}
        title={t('actions.clearCompletedHint')}
        onClick={() => run('clearCompleted', ids)}
      >
        <ListX aria-hidden /> {t('actions.clearCompleted')}
      </Button>
      <Divider />
      {/* the title sits on a wrapper: a disabled button shows none */}
      <span title={picked ? undefined : t('actions.deleteHint')}>
        <Button
          variant="outline"
          size="sm"
          className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={!picked}
          onClick={() => setDeleting(selected)}
        >
          <Trash2 aria-hidden /> {t('actions.delete')}
        </Button>
      </span>
      <div className="ms-auto flex items-center gap-1">
        <WhenDone value={whenDone} />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('actions.mini')}
          title={t('actions.mini')}
          onClick={() => window.api.windowAction('toggleMini')}
        >
          <PictureInPicture2 aria-hidden />
        </Button>
      </div>
      <DeleteDialog jobs={deleting} onClose={() => setDeleting(null)} />
    </div>
  )
}
