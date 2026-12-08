import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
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
  children: ReactNode
}

const FIELD = ':is(input:not([type="hidden"], [readonly]), textarea:not([readonly]), select):not(:disabled)'

function show(dialog: HTMLDialogElement): void {
  if (dialog.open) return
  dialog.showModal()
  const target = dialog.querySelector<HTMLElement>(`:scope > .modal-body ${FIELD}`) ?? dialog.querySelector<HTMLElement>(':scope > .modal-foot button:not(:disabled)')
  target?.focus()
}

export function Modal({ open, ...props }: ModalProps & { open: boolean }) {
  return open ? <ModalDialog {...props} /> : null
}

function ModalDialog({ onClose, title, subtitle, icon, width = 440, footer, busy = false, lightDismiss = false, children }: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [closes, setCloses] = useState(0)

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    const returnFocus = document.activeElement
    show(dialog)
    return () => {
      dialog.close()
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus()
    }
  }, [])
  useLayoutEffect(() => show(dialogRef.current!), [closes])

  return (
    <dialog
      ref={dialogRef}
      className="modal-card"
      style={{ '--modal-width': `${String(width)}px` } as CSSProperties}
      aria-labelledby={titleId}
      closedby={busy ? 'none' : lightDismiss ? 'any' : 'closerequest'}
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
      <div className="modal-body">{children}</div>
      {footer !== undefined && <div className="modal-foot">{footer}</div>}
    </dialog>
  )
}
