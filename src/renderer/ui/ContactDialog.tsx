import { useEffect, useState } from 'react'
import { useFieldErrors } from '../lib/useFieldErrors'
import { Button } from './Button'
import { TextField } from './fields'
import { IconButton } from './IconButton'
import { TrashIcon } from './icons'
import { Modal } from './Modal'

// Add/edit-contact modal. Presentational: the caller supplies onSubmit (which may
// throw to surface a validation error) and owns persistence. When onDelete is
// given the dialog is in edit mode and shows a delete (trash) action. Fields
// reset to the initial values each time the dialog opens. The address hint is a
// prop (not read from brand here) because it depends on the build network — the
// ui layer stays free of the data cache that knows it.
export function ContactDialog({
  open,
  onClose,
  onSubmit,
  onDelete,
  addressPlaceholder,
  title = 'Add contact',
  initialName = '',
  initialAddress = '',
  submitLabel = 'Save',
}: {
  open: boolean
  onClose: () => void
  onSubmit: (name: string, address: string) => Promise<void>
  onDelete?: () => Promise<void>
  addressPlaceholder: string
  title?: string
  initialName?: string
  initialAddress?: string
  submitLabel?: string
}) {
  const [name, setName] = useState(initialName)
  const [address, setAddress] = useState(initialAddress)
  const [error, setError] = useState<string | null>(null)
  const [rejected, setRejected] = useState(false)
  const [busy, setBusy] = useState(false)
  const check = useFieldErrors({
    name: name.trim() === '' ? 'Enter a name.' : null,
    address: address.trim() === '' ? 'Enter an address.' : null,
  })
  const { reset } = check

  useEffect(() => {
    if (open) {
      setName(initialName)
      setAddress(initialAddress)
      setError(null)
      setRejected(false)
      setBusy(false)
      reset()
    }
  }, [open, initialName, initialAddress, reset])

  async function save(): Promise<void> {
    if (busy || !check.submit()) return
    setError(null)
    setRejected(false)
    setBusy(true)
    try {
      await onSubmit(name.trim(), address.trim())
      onClose()
    } catch (e) {
      if (!check.report(e, { name: 'name', address: 'address' })) {
        setError((e as Error).message)
        setRejected(true)
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (onDelete === undefined) return
    setError(null)
    setRejected(false)
    setBusy(true)
    try {
      await onDelete()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const footer = (
    <>
      {onDelete !== undefined && (
        <IconButton className="modal-icon-action" label="Delete contact" hint="Delete" disabled={busy} onClick={() => void remove()}>
          <TrashIcon size={16} />
        </IconButton>
      )}
      <Button variant="secondary" className="modal-action" disabled={busy} onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" className="modal-action" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </>
  )

  return (
    <Modal open={open} busy={busy} onClose={onClose} onSubmit={() => void save()} error={error} title={title} width={420} footer={footer}>
      <div className="form-fields">
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alice" aria-label="Contact name" {...check.field('name')} />
        <TextField
          label="Address"
          mono
          required
          value={address}
          onChange={(e) => {
            setAddress(e.target.value)
            setRejected(false)
          }}
          placeholder={addressPlaceholder}
          aria-label="Contact address"
          state={rejected ? 'error' : 'default'}
          {...check.field('address')}
        />
      </div>
    </Modal>
  )
}
