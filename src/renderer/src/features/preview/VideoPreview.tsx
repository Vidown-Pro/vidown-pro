import { CircleCheck } from 'lucide-react'
import type { VideoPreview as Video } from '@shared/types'
import { Thumbnail } from '@/components/Thumbnail'
import { formatDuration } from '@/lib/format'

export function VideoPreview({ video }: { video: Video }): React.JSX.Element {
  const meta = [video.uploader, video.durationSec !== undefined && formatDuration(video.durationSec), video.uploadDate].filter(Boolean)
  return (
    <div className="flex gap-3">
      <Thumbnail src={video.thumbnail} className="w-40 rounded-lg" />
      <div className="min-w-0 space-y-1">
        <h2 className="selectable line-clamp-3 text-[14px] leading-snug font-semibold">{video.title}</h2>
        <p className="text-[12px] text-muted-foreground">{meta.join(' · ')}</p>
        {video.downloadedAt && (
          <p className="flex items-center gap-1.5 text-[12px] text-success">
            <CircleCheck aria-hidden className="size-3.5" />
            Downloaded on {new Date(video.downloadedAt).toLocaleDateString()}
          </p>
        )}
      </div>
    </div>
  )
}
