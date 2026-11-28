import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

/** A question before something that can't be undone. The safe button comes first, so it has the focus. */
export function ConfirmDialog({
  open,
  title,
  body,
  keep,
  confirm,
  onConfirm,
  onClose,
  children
}: {
  open: boolean
  title: string
  body: string
  /** the button that changes nothing */
  keep: string
  /** the button that goes ahead */
  confirm: React.ReactNode
  onConfirm: () => void
  onClose: () => void
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{keep}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              onClose()
              onConfirm()
            }}
          >
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
