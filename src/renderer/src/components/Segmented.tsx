import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/utils'

/** One choice from a row of options. A radio group: the arrow keys move between them. */
export function Segmented<T extends string | number>({
  value,
  items,
  onChange,
  label,
  fill = false
}: {
  value: T
  items: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  /** equal columns across the full width */
  fill?: boolean
}): React.JSX.Element {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={String(value)}
      onValueChange={(v) => onChange(items.find((i) => String(i.value) === v)!.value)}
      className={cn(
        'gap-1 rounded-lg bg-muted p-1',
        fill ? 'grid auto-cols-fr grid-flow-col' : 'flex'
      )}
    >
      {items.map((i) => (
        <RadioGroup.Item
          key={String(i.value)}
          value={String(i.value)}
          className={cn(
            'rounded-md font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=checked]:shadow-sm',
            fill ? 'h-8 text-[13px]' : 'h-7 min-w-9 px-2.5 text-[12px]'
          )}
        >
          {i.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
