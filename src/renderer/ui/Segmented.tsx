import { useId, type ReactNode } from 'react'

export interface SegmentedOption<T extends string> {
  readonly value: T
  readonly label: ReactNode
  /** Renders the segment greyed-out and unselectable (e.g. "coming soon"). */
  readonly disabled?: boolean
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
}

function segmentClass(disabled: boolean | undefined): string {
  return disabled === true ? 'segmented-btn segmented-btn--disabled' : 'segmented-btn'
}

export function Segmented<T extends string>({ options, value, onChange, ariaLabel }: SegmentedProps<T>) {
  const name = useId()
  return (
    <div className="segmented" role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <label key={o.value} className={segmentClass(o.disabled)}>
          <input
            type="radio"
            className="segmented-input"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={o.disabled === true}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  )
}

export function segmentedTabId(id: string, value: string): string {
  return `${id}-tab-${value}`
}

export function SegmentedTabs<T extends string>({ id, options, value, onChange, ariaLabel }: SegmentedProps<T> & { id: string }) {
  const select = (next: T): void => {
    if (next !== value) onChange(next)
  }
  return (
    <div className="segmented" role="tablist" aria-label={ariaLabel} {...{ focusgroup: 'tablist nomemory' }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          id={segmentedTabId(id, o.value)}
          aria-selected={o.value === value}
          className={segmentClass(o.disabled)}
          disabled={o.disabled === true}
          {...(o.value === value ? { focusgroupstart: '' } : {})}
          onFocus={() => select(o.value)}
          onClick={() => select(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SegmentedPanel({ tabs, value, children }: { tabs?: string; value: string; children: ReactNode }) {
  return (
    <div className="segmented-panel" {...(tabs !== undefined ? { role: 'tabpanel', 'aria-labelledby': segmentedTabId(tabs, value) } : {})}>
      {children}
    </div>
  )
}

export function SegmentedButtons<T extends string>({ options, value, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-current={o.value === value ? 'true' : undefined}
          className={segmentClass(o.disabled)}
          disabled={o.disabled === true}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
