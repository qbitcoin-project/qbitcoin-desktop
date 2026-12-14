import { useEffect, useLayoutEffect, useState } from 'react'
import { inputField, type InputField } from '../../shared/fieldError'
import { announce, silence } from './announce'

export type FieldErrors<K extends string> = Readonly<Record<K, string | null>>

export interface FieldBinding {
  ref: (node: HTMLElement | null) => void
  error: string | null
  onInput: () => void
  onBlur: () => void
}

const NONE: ReadonlySet<never> = new Set()
const NO_REFUSALS: ReadonlyMap<never, string> = new Map<never, string>()

function spoken(node: HTMLElement, text: string): string {
  const label = (node.getAttribute('aria-label') ?? (node as HTMLInputElement).labels?.[0]?.textContent ?? '').trim()
  return `${label === '' ? '' : `${label}: `}Error: ${text}`
}

export function createFieldTracker<K extends string>(initial: FieldErrors<K>, render: (shown: ReadonlySet<K>, refused: ReadonlyMap<K, string>) => void, focus: (name: K) => void) {
  let errors = initial
  let shown: ReadonlySet<K> = NONE
  // What the form's last attempt was refused for, by field, until that field is edited.
  let refused: ReadonlyMap<K, string> = NO_REFUSALS
  let pressed = false
  let changes = 0
  const edited = new Set<K>()
  const nodes = new Map<K, HTMLElement>()
  const refs = new Map<K, (node: HTMLElement | null) => void>()
  const waiting: (() => void)[] = []

  const put = (next: ReadonlySet<K>, nextRefused: ReadonlyMap<K, string> = refused): void => {
    shown = next
    refused = nextRefused
    render(next, nextRefused)
  }
  const hide = (name: K): void => {
    const node = nodes.get(name)
    if (node !== undefined) silence(node)
    if (!shown.has(name) && !refused.has(name)) return
    const next = new Set(shown)
    next.delete(name)
    const left = new Map(refused)
    left.delete(name)
    put(next, left)
  }
  const reveal = (name: K): void => {
    if (!edited.has(name) || shown.has(name)) return
    put(new Set(shown).add(name))
    const text = errors[name]
    const node = nodes.get(name)
    if (text !== null && node?.isConnected === true) announce(node, spoken(node, text))
  }

  return {
    sync: (next: FieldErrors<K>): void => {
      errors = next
    },
    node: (name: K): HTMLElement | undefined => nodes.get(name),
    ref: (name: K): ((node: HTMLElement | null) => void) => {
      let ref = refs.get(name)
      if (ref === undefined) {
        ref = (node) => {
          if (node === null) nodes.delete(name)
          else nodes.set(name, node)
        }
        refs.set(name, ref)
      }
      return ref
    },
    edit: (name: K): void => {
      changes++
      edited.add(name)
      hide(name)
    },
    // A blur error waits for the pointer to be released, so the layout does not move under a click.
    // Whatever happens to the form in between cancels the wait.
    leave: (name: K): void => {
      const seen = changes
      if (pressed) waiting.push(() => { if (seen === changes) reveal(name) })
      else reveal(name)
    },
    clear: (name: K): void => {
      changes++
      edited.delete(name)
      hide(name)
    },
    submit: (): boolean => {
      changes++
      silence()
      edited.clear()
      const invalid = (Object.keys(errors) as K[]).filter((name) => errors[name] !== null)
      put(invalid.length === 0 ? NONE : new Set(invalid), NO_REFUSALS)
      if (invalid.length > 0) focus(invalid[0]!)
      return invalid.length === 0
    },
    reset: (): void => {
      changes++
      silence()
      edited.clear()
      put(NONE, NO_REFUSALS)
    },
    refuse: (name: K, message: string): void => {
      changes++
      put(shown, new Map(refused).set(name, message))
      focus(name)
    },
    press: (): void => {
      pressed = true
    },
    release: (): void => {
      pressed = false
      const run = waiting.splice(0)
      if (run.length > 0) setTimeout(() => { for (const show of run) show() })
    },
  }
}

/** Decides when each field's error is shown: after the field was edited and left, or after a submit attempt.
 * `errors` holds the message for every field's current value, in the order the fields appear. */
export function useFieldErrors<K extends string>(errors: FieldErrors<K>) {
  const [{ shown, refused }, setView] = useState<{ shown: ReadonlySet<K>; refused: ReadonlyMap<K, string> }>({ shown: NONE, refused: NO_REFUSALS })
  const [target, setTarget] = useState<{ readonly name: K } | null>(null)
  const [tracker] = useState(() => createFieldTracker<K>(errors, (nextShown, nextRefused) => setView({ shown: nextShown, refused: nextRefused }), (name) => setTarget({ name })))
  useLayoutEffect(() => {
    tracker.sync(errors)
  })
  useLayoutEffect(() => {
    if (target !== null) tracker.node(target.name)?.focus()
  }, [tracker, target])
  useEffect(() => {
    window.addEventListener('pointerdown', tracker.press, true)
    window.addEventListener('pointerup', tracker.release, true)
    window.addEventListener('pointercancel', tracker.release, true)
    window.addEventListener('blur', tracker.release)
    return () => {
      window.removeEventListener('pointerdown', tracker.press, true)
      window.removeEventListener('pointerup', tracker.release, true)
      window.removeEventListener('pointercancel', tracker.release, true)
      window.removeEventListener('blur', tracker.release)
    }
  }, [tracker])

  const visible = (name: K): boolean => shown.has(name) && errors[name] !== null
  return {
    visible,
    field: (name: K): FieldBinding => ({
      ref: tracker.ref(name),
      error: refused.get(name) ?? (visible(name) ? errors[name] : null),
      onInput: () => tracker.edit(name),
      onBlur: () => tracker.leave(name),
    }),
    /** Shows every error and moves focus to the first invalid field; true when there is none. */
    submit: tracker.submit,
    reset: tracker.reset,
    /** For a value the form filled in itself: hides the field's error until it is edited again. */
    clear: tracker.clear,
    /** Shows a message the main process gave for one field, under that field, and moves focus there. */
    refuse: tracker.refuse,
    /** Places a refused attempt under its field. `fields` maps what main names to this form's fields;
     * false when the error belongs to none of them. */
    report: (error: unknown, fields: Partial<Record<InputField, K>>): boolean => {
      const input = inputField(error)
      const name = input === undefined ? undefined : fields[input]
      if (name === undefined) return false
      tracker.refuse(name, (error as Error).message)
      return true
    },
  }
}
