import { useState } from 'react'
import { ClipboardPaste, Link2, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isHttpUrl } from '@shared/url'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function UrlBar({ onSubmit }: { onSubmit: (url: string) => void }): React.JSX.Element {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  const submit = (raw: string): void => {
    const url = raw.trim()
    if (!isHttpUrl(url)) {
      setError(t('url.notLink'))
      return
    }
    setError('')
    setValue('')
    onSubmit(url)
  }

  const paste = async (): Promise<void> => {
    try {
      const text = await window.api.readClipboard()
      setValue(text)
      if (isHttpUrl(text)) submit(text)
    } catch {
      setError(t('url.clipboardFailed'))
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
          <Link2
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={t('url.label')}
            aria-invalid={!!error}
            placeholder={t('url.placeholder')}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            className="h-10 ps-9"
            dir="auto"
            spellCheck={false}
          />
        </div>
        <Button type="button" variant="outline" className="h-10" onClick={paste}>
          <ClipboardPaste aria-hidden /> {t('url.paste')}
        </Button>
        <Button type="submit" className="h-10">
          <Plus aria-hidden /> {t('url.add')}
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
