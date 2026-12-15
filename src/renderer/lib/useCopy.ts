import { useEffect, useRef, useState } from 'react'
import { announce } from './announce'

export type CopyResult = 'copied' | 'failed'
const SHOWN_MS = 1500
const TEXT: Record<CopyResult, string> = { copied: 'Copied', failed: 'Copy failed' }

let lastAnnounced = ''

// A screen reader skips a message equal to the one before it; the trailing
// no-break space makes a repeated one differ without being read aloud.
function say(from: Element, text: string): void {
  const message = text === lastAnnounced ? `${text}\u00A0` : text
  lastAnnounced = message
  announce(from, message)
}

export function copyText(result: CopyResult | null, idle: string): string {
  return result === null ? idle : TEXT[result]
}

// Writes to the clipboard and reports the outcome for a moment, both as state
// for the control that was pressed and as an announcement.
export function useCopy(): { readonly write: (text: string, from: Element) => void; readonly result: (text?: string) => CopyResult | null } {
  const [last, setLast] = useState<{ readonly text: string; readonly result: CopyResult } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const report = (text: string, result: CopyResult, from: Element): void => {
    clearTimeout(timer.current)
    setLast({ text, result })
    say(from, TEXT[result])
    timer.current = setTimeout(() => setLast(null), SHOWN_MS)
  }
  return {
    write: (text, from) => {
      navigator.clipboard.writeText(text).then(() => report(text, 'copied', from), () => report(text, 'failed', from))
    },
    result: (text) => (last !== null && (text === undefined || text === last.text) ? last.result : null),
  }
}
