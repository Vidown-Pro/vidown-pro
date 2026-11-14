import { ListVideo, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** A watch link that also carries a playlist: ask before fetching anything. */
export function PlaylistChoiceDialog({
  url,
  onChoose,
  onCancel
}: {
  url: string | null
  onChoose: (choice: 'video' | 'playlist') => void
  onCancel: () => void
}): React.JSX.Element {
  return (
    <Dialog open={!!url} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>This video is part of a playlist</DialogTitle>
          <DialogDescription>Download just this video, or pick videos from the whole playlist?</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 pt-2">
          <Button variant="outline" className="h-auto flex-col gap-1.5 py-4" onClick={() => onChoose('video')}>
            <Video aria-hidden className="size-5" />
            Just this video
          </Button>
          <Button className="h-auto flex-col gap-1.5 py-4" onClick={() => onChoose('playlist')}>
            <ListVideo aria-hidden className="size-5" />
            Whole playlist
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
