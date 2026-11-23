import { useState } from 'react'
import { Film } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Thumbnail({
  src,
  className
}: {
  src?: string
  className?: string
}): React.JSX.Element {
  const [broken, setBroken] = useState(false)
  return (
    <div
      className={cn(
        'relative aspect-video shrink-0 overflow-hidden rounded-md bg-muted',
        className
      )}
    >
      {src && !broken ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      ) : (
        <Film aria-hidden className="absolute inset-0 m-auto size-5 text-muted-foreground/60" />
      )}
    </div>
  )
}
