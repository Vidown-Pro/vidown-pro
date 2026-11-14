import { useEffect, useRef, useState } from 'react'
import { Link2 } from 'lucide-react'
import { toast } from 'sonner'
import i18n from '@/i18n'
import { linkFromDrop, shouldOfferClipboard } from '@/lib/links'

/** When the window gains focus, offer a freshly copied YouTube link (once per link). */
export function useClipboardOffer(enabled: boolean, jobUrls: string[], onAdd: (url: string) => void): void {
  const last = useRef<string | undefined>(undefined)
  const latest = useRef({ jobUrls, onAdd })
  latest.current = { jobUrls, onAdd }

  useEffect(() => {
    if (!enabled) return
    const check = async (): Promise<void> => {
      const text = await window.api.readClipboard().catch(() => '')
      if (!shouldOfferClipboard(text, last.current, latest.current.jobUrls)) return
      last.current = text
      toast(i18n.t('intake.offer'), {
        description: text,
        duration: 12_000,
        action: { label: i18n.t('intake.add'), onClick: () => latest.current.onAdd(text) }
      })
    }
    void check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [enabled])
}

/** Accept a link dropped anywhere on the window; returns whether something is being dragged over it. */
export function useLinkDrop(onAdd: (url: string) => void): boolean {
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)
  const latest = useRef(onAdd)
  latest.current = onAdd

  useEffect(() => {
    const enter = (e: DragEvent): void => {
      e.preventDefault()
      depth.current++
      setDragging(true)
    }
    const over = (e: DragEvent): void => e.preventDefault() // required for drop to fire
    const leave = (): void => {
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) setDragging(false)
    }
    const drop = (e: DragEvent): void => {
      e.preventDefault()
      depth.current = 0
      setDragging(false)
      const link = e.dataTransfer && linkFromDrop(e.dataTransfer)
      if (link) latest.current(link)
      else toast.error(i18n.t('intake.dropNotLink'))
    }
    document.addEventListener('dragenter', enter)
    document.addEventListener('dragover', over)
    document.addEventListener('dragleave', leave)
    document.addEventListener('drop', drop)
    return () => {
      document.removeEventListener('dragenter', enter)
      document.removeEventListener('dragover', over)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('drop', drop)
    }
  }, [])
  return dragging
}

export function DropOverlay(): React.JSX.Element {
  return (
    <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[1px]">
      <div className="flex items-center gap-2 rounded-lg bg-background px-4 py-2.5 text-[13px] font-medium shadow-sm">
        <Link2 aria-hidden className="size-4 text-primary" />
        {i18n.t('intake.dropHere')}
      </div>
    </div>
  )
}
