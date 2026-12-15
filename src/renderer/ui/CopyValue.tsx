import type { CSSProperties } from 'react'
import { copyText, useCopy } from '../lib/useCopy'
import { IconButton, useHint } from './IconButton'
import { AlertIcon, CheckIcon, CopyIcon } from './icons'

// A value that is copied when pressed. `label` names the action ("Copy
// address"); the full value is the button's description, and its hint when a
// shortened `display` is shown instead.
export function CopyValue({ text, display, label, className, style }: { text: string; display?: string; label: string; className?: string; style?: CSSProperties }) {
  const copy = useCopy()
  const result = copy.result()
  const [trigger, hint] = useHint(display !== undefined && display !== text ? text : undefined, 'hint--value')
  return (
    <>
      <button
        type="button"
        className={className === undefined ? 'copy-value' : `copy-value ${className}`}
        data-copy={result ?? undefined}
        aria-label={label}
        aria-description={text}
        onClick={(event) => copy.write(text, event.currentTarget)}
        style={style}
        {...trigger}
      >
        {copyText(result, display ?? text)}
      </button>
      {hint}
    </>
  )
}

// An icon-only button that copies `text`; `label` names what is copied.
export function CopyButton({ text, label, size = 16, disabled }: { text: string | null; label: string; size?: number; disabled?: boolean }) {
  const copy = useCopy()
  const result = copy.result()
  return (
    <IconButton className="copy-button" data-copy={result ?? undefined} label={label} hint={copyText(result, 'Copy')} disabled={disabled}
      onClick={(event) => { if (text !== null) copy.write(text, event.currentTarget) }}>
      {result === 'copied' ? <CheckIcon size={size} /> : result === 'failed' ? <AlertIcon size={size} /> : <CopyIcon size={size} />}
    </IconButton>
  )
}
