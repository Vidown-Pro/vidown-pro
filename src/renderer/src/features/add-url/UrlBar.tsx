import { useState } from 'react'
import { ClipboardPaste, Link2, Plus } from 'lucide-react'
import { isHttpUrl } from '@shared/url'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function UrlBar({ onSubmit }: { onSubmit: (url: string) => void }): React.JSX.Element {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  const submit = (raw: string): void => {
    const url = raw.trim()
    if (!isHttpUrl(url)) {
      setError("That doesn't look like a link. Copy the address from YouTube and paste it here.")
      return
    }
    setError('')
    setValue('')
    onSubmit(url)
  }

  const paste = async (): Promise<void> => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      setValue(text)
      if (isHttpUrl(text)) submit(text)
    } catch {
      setError('Could not read the clipboard. Paste with Ctrl+V instead.')
    }
  }

  return (
    <form
      className="space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        submit(value)
      }}
    >
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Video or playlist link"
            aria-invalid={!!error}
            placeholder="Paste a YouTube video or playlist link…"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            className="h-10 pl-9"
            spellCheck={false}
          />
        </div>
        <Button type="button" variant="outline" className="h-10" onClick={paste}>
          <ClipboardPaste aria-hidden /> Paste
        </Button>
        <Button type="submit" className="h-10">
          <Plus aria-hidden /> Add
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
