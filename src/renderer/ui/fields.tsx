import { createContext, useContext, useEffect, useId, useRef, useState, type AriaAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'
import { AlertIcon, EyeIcon, EyeOffIcon } from './icons'

export type FieldState = 'default' | 'error' | 'success'

function fieldClass(state: FieldState, mono: boolean, invalid: boolean): string {
  return ['field', invalid ? 'field--error' : state === 'success' ? 'field--success' : '', mono ? 'field--mono' : '']
    .filter(Boolean)
    .join(' ')
}

function hintClass(state: FieldState): string {
  return `field-hint${state === 'error' ? ' field-hint--error' : state === 'success' ? ' field-hint--success' : ''}`
}

export const FieldErrorContext = createContext<string | undefined>(undefined)

// Shared by every field: the hint (help text or error) becomes the input's
// description, and the error state is exposed as aria-invalid, not only as a red
// border. Explicit aria props from the caller are kept.
function useA11yProps(fieldId: string, hint: ReactNode, state: FieldState, error: string | null | undefined, describedBy: string | undefined, invalid: AriaAttributes['aria-invalid']) {
  const errorId = useContext(FieldErrorContext)
  const own = hasError(error)
  const ids = [describedBy, hint !== undefined ? `${fieldId}-hint` : undefined, own ? `${fieldId}-error` : undefined, state === 'error' ? errorId : undefined].filter(Boolean).join(' ')
  return { 'aria-describedby': ids === '' ? undefined : ids, 'aria-invalid': invalid ?? (state === 'error' || own ? true : undefined) }
}

function hasError(error: string | null | undefined): error is string {
  return error !== null && error !== undefined && error !== ''
}

export function ErrorMessage({ text }: { text: string }) {
  return (
    <>
      <AlertIcon size={14} />
      <span>
        <span className="sr-only">Error: </span>
        {text}
      </span>
    </>
  )
}

function FieldError({ fieldId, error }: { fieldId: string; error: string | null | undefined }) {
  return hasError(error) ? <div id={`${fieldId}-error`} className="field-error"><ErrorMessage text={error} /></div> : null
}

function useHintClass(state: FieldState): string {
  const errorId = useContext(FieldErrorContext)
  return hintClass(state === 'error' && errorId !== undefined ? 'default' : state)
}

const identifierProps = { spellCheck: false, autoCorrect: 'off', autoCapitalize: 'none' } as const

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> {
  ref?: Ref<HTMLInputElement>
  label?: string
  hint?: ReactNode
  state?: FieldState
  error?: string | null
  mono?: boolean
}

// Labelled text input. The label is tied to the input via htmlFor/useId so it is
// announced by screen readers and clickable.
export function TextField({ label, hint, state = 'default', error, mono = false, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: TextFieldProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const a11y = useA11yProps(fieldId, hint, state, error, describedBy, invalid)
  const hintClassName = useHintClass(state)
  return (
    <div>
      {label !== undefined && (
        <label className="field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      <input id={fieldId} className={fieldClass(state, mono, state === 'error' || hasError(error))} {...(mono ? identifierProps : undefined)} {...rest} {...a11y} />
      {hint !== undefined && <div id={`${fieldId}-hint`} className={hintClassName}>{hint}</div>}
      <FieldError fieldId={fieldId} error={error} />
    </div>
  )
}

interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'type'> {
  ref?: Ref<HTMLInputElement>
  label?: string
  hint?: ReactNode
  state?: FieldState
  error?: string | null
}

// Password input with a self-contained show/hide toggle (its own state, so two
// instances toggle independently). The toggle is a real button with an aria-label.
export function PasswordField({ label, hint, state = 'default', error, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: PasswordFieldProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const a11y = useA11yProps(fieldId, hint, state, error, describedBy, invalid)
  const hintClassName = useHintClass(state)
  const [show, setShow] = useState(false)
  useEffect(() => {
    const hide = (): void => setShow(false)
    const visibility = (): void => { if (document.visibilityState !== 'visible') hide() }
    window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])
  useEffect(() => { if (rest.value === '') setShow(false) }, [rest.value])
  return (
    <div>
      {label !== undefined && (
        <label className="field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      <div className={state === 'error' || hasError(error) ? 'field-wrap field-wrap--error' : 'field-wrap'} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShow(false)
      }}>
        <input id={fieldId} type={show ? 'text' : 'password'} autoComplete="current-password" {...rest} {...a11y}
          spellCheck={false} autoCorrect="off" autoCapitalize="none"
          onCopy={(event) => event.preventDefault()} onCut={(event) => event.preventDefault()} onDragStart={(event) => event.preventDefault()} />
        <button
          type="button"
          className="field-affix-btn"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow((v) => !v)}
        >
          {show ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
        </button>
      </div>
      {hint !== undefined && <div id={`${fieldId}-hint`} className={hintClassName}>{hint}</div>}
      <FieldError fieldId={fieldId} error={error} />
    </div>
  )
}

interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> {
  ref?: Ref<HTMLTextAreaElement>
  label?: string
  hint?: ReactNode
  state?: FieldState
  error?: string | null
  mono?: boolean
}

// Grows with its content (textarea.field uses field-sizing), so `rows` sets the
// minimum height: that many lines plus the 14px padding and 1px border each side.
export function TextArea({ label, hint, state = 'default', error, mono = false, id, rows, style, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: TextAreaProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const a11y = useA11yProps(fieldId, hint, state, error, describedBy, invalid)
  const hintClassName = useHintClass(state)
  const sized = rows !== undefined ? { minHeight: `calc(${rows}lh + 30px)`, ...style } : style
  return (
    <div>
      {label !== undefined && (
        <label className="field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      <textarea id={fieldId} className={fieldClass(state, mono, state === 'error' || hasError(error))} rows={rows} style={sized} {...(mono ? identifierProps : undefined)} {...rest} {...a11y} />
      {hint !== undefined && <div id={`${fieldId}-hint`} className={hintClassName}>{hint}</div>}
      <FieldError fieldId={fieldId} error={error} />
    </div>
  )
}

export function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  if (!event.nativeEvent.isComposing) event.currentTarget.form?.requestSubmit()
}

interface LabelInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'onBlur'> {
  /** Receives the edited value when editing ends (blur or Enter). */
  onCommit: (value: string) => void
  /** Discards the draft and closes the editor when Escape is pressed. */
  onCancel: () => void
  /** The smaller size used inside list rows. */
  compact?: boolean
}

// Inline editor for a short local label, mounted only while editing. It commits on
// blur; Enter commits too, except during IME composition. Escape cancels without
// letting the subsequent blur commit or the containing drawer close.
export function LabelInput({ onCommit, onCancel, compact = false, onKeyDown, ...rest }: LabelInputProps) {
  const settled = useRef(false)
  return (
    <input
      autoFocus
      className={compact ? 'field field--label field--compact' : 'field field--label'}
      {...rest}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented) return
        if (event.key !== 'Escape' && event.key !== 'Enter') return
        event.stopPropagation()
        if (event.nativeEvent.isComposing) return
        event.preventDefault()
        if (event.key === 'Escape') {
          settled.current = true
          onCancel()
        } else {
          event.currentTarget.blur()
        }
      }}
      onBlur={(event) => {
        if (settled.current) return
        settled.current = true
        onCommit(event.currentTarget.value)
      }}
    />
  )
}

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'type'> {
  ref?: Ref<HTMLInputElement>
  label: ReactNode
  error?: string | null
}

export function Checkbox({ label, error, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: CheckboxProps) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const a11y = useA11yProps(fieldId, undefined, 'default', error, describedBy, invalid)
  return (
    <div>
      <label className={hasError(error) ? 'checkbox-row checkbox-row--error' : 'checkbox-row'} htmlFor={fieldId}>
        <input id={fieldId} type="checkbox" {...rest} {...a11y} />
        <span>{label}</span>
      </label>
      <FieldError fieldId={fieldId} error={error} />
    </div>
  )
}
