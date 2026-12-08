import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { FieldErrorContext } from './fields'
import { CloseIcon } from './icons'

interface ModalProps {
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  width?: number
  footer?: ReactNode
  busy?: boolean
  lightDismiss?: boolean
  onSubmit?: () => void
  error?: string | null
  children: ReactNode
}

const FIELD = ':is(input:not([type="hidden"], [type="radio"], [readonly]), textarea:not([readonly]), select):not(:disabled)'
const CONTROL = 'button:not(:disabled), input[type="radio"]:checked:not(:disabled)'

function focusStart(dialog: HTMLDialogElement): void {
  const root = dialog.querySelector(':scope > .modal-form') ?? dialog
  const target = root.querySelector<HTMLElement>(`:scope > .modal-body ${FIELD}`) ?? root.querySelector<HTMLElement>(':scope > .modal-foot button:not(:disabled)')
  target?.focus()
}

function show(dialog: HTMLDialogElement): void {
  if (dialog.open) return
  dialog.showModal()
  focusStart(dialog)
}

export function Modal({ open, ...props }: ModalProps & { open: boolean }) {
  return open ? <ModalDialog {...props} /> : null
}

function ModalDialog({ onClose, title, subtitle, icon, width = 440, footer, busy = false, lightDismiss = false, onSubmit, error, children }: ModalProps) {
  const titleId = useId()
  const errorId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [closes, setCloses] = useState(0)
  const focused = useRef<Element | null>(null)
  const wasBusy = useRef(busy)

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    const returnFocus = document.activeElement
    show(dialog)
    const observer = new MutationObserver((records) => {
      const lost = focused.current
      if (!dialog.open || lost === null || lost.isConnected) return
      focused.current = null
      if (dialog.contains(document.activeElement)) return
      const body = dialog.querySelector('.modal-body')
      const place = records.find((record) => Array.from(record.removedNodes).some((node) => node.contains(lost)))?.target
      const near = place instanceof Element && place !== body && body?.contains(place) === true
        ? place.querySelector<HTMLElement>(FIELD) ?? place.querySelector<HTMLElement>(CONTROL)
        : null
      if (near !== null) near.focus()
      else focusStart(dialog)
    })
    observer.observe(dialog, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      dialog.close()
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus()
    }
  }, [])
  useLayoutEffect(() => show(dialogRef.current!), [closes])
  useLayoutEffect(() => {
    const ended = wasBusy.current && !busy
    wasBusy.current = busy
    if (!ended) return
    const dialog = dialogRef.current!
    const invalid = dialog.querySelector<HTMLElement>(`${FIELD}[aria-invalid="true"]`)
    if (invalid !== null) invalid.focus()
    else if (!dialog.contains(document.activeElement)) focusStart(dialog)
  }, [busy])

  const content = (
    <FieldErrorContext value={error ? errorId : undefined}>
      <div className="modal-body">{children}</div>
      {error ? <p id={errorId} role="alert" className="modal-error">{error}</p> : null}
      {footer !== undefined && <div className="modal-foot">{footer}</div>}
    </FieldErrorContext>
  )

  return (
    <dialog
      ref={dialogRef}
      className="modal-card"
      style={{ '--modal-width': `${String(width)}px` } as CSSProperties}
      aria-labelledby={titleId}
      closedby={busy ? 'none' : lightDismiss ? 'any' : 'closerequest'}
      onFocus={(event) => {
        focused.current = event.target
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClose={(event) => {
        const dialog = event.currentTarget
        if (!dialog.isConnected || dialog.open) return
        if (!busy) onClose()
        setCloses((count) => count + 1)
      }}
    >
      <div className="modal-head">
        {icon}
        <div className="modal-heading">
          <h1 className="modal-title" id={titleId}>
            {title}
          </h1>
          {subtitle !== undefined && <div className="modal-sub">{subtitle}</div>}
        </div>
        <button type="button" className="modal-close" aria-label="Close" disabled={busy} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      {onSubmit !== undefined ? (
        <form
          className="modal-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) onSubmit()
          }}
        >
          {content}
        </form>
      ) : content}
    </dialog>
  )
}
