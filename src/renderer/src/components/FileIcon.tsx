import { createElement } from 'react'
import {
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Package,
  type LucideIcon
} from 'lucide-react'
import { fileExt } from '@shared/url'
import { cn } from '@/lib/utils'

const KINDS: [LucideIcon, string][] = [
  [Package, 'exe msi msix appx apk dmg'],
  [FileArchive, 'zip rar 7z tar gz tgz bz2 xz iso img'],
  [FileImage, 'jpg jpeg png gif webp bmp tif tiff svg heic psd'],
  [FileAudio, 'mp3 wav flac m4a aac ogg opus wma'],
  [FileVideo, 'mp4 mkv avi mov webm wmv m4v'],
  [FileText, 'pdf doc docx xls xlsx ppt pptx odt ods txt csv rtf epub']
]

/** The icon for a file name's type (archive, image, app…). */
export function FileTypeIcon({
  name,
  className
}: {
  name: string
  className?: string
}): React.JSX.Element {
  const ext = fileExt(name)
  const icon = KINDS.find(([, exts]) => exts.split(' ').includes(ext))?.[0] ?? File
  return createElement(icon, { 'aria-hidden': true, className })
}

/** The file-download stand-in for a video thumbnail: same box, an icon for the file type. */
export function FileIcon({
  name,
  className
}: {
  name: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('relative aspect-video shrink-0 rounded-md bg-muted', className)}>
      <FileTypeIcon name={name} className="absolute inset-0 m-auto size-6 text-muted-foreground" />
    </div>
  )
}
