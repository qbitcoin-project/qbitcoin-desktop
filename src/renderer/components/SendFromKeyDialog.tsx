import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react'
import type { AddressAlgo, SendPreview, SweepScan } from '../../shared/protocol'
import { sendRecovery } from '../../shared/sendErrors'
import { DelegationNotice } from './DelegationNotice'
import { SensitiveContent, secretInputProps } from './SensitiveContent'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import { useKeyInspection } from '../lib/useKeyInspection'
import { useOperation } from '../lib/useOperation'
import { useFieldErrors } from '../lib/useFieldErrors'
import { validateAmount } from '../lib/amountValidation'
import { formatNative } from '../lib/format'
import { wallet } from '../lib/wallet'
import { useAssetLabel } from '../lib/walletData'
import { Alert, AtomIcon, Button, Modal, Pill, Segmented, TextArea, TextField, repeatedClick, submitOnEnter } from '../ui'
import './SendFromKeyDialog.css'

// "Send from a key" — the one-dialog quick path: paste a WIF, see its balance,
// send, done. Backed by the EPHEMERAL sweep session in main (sweep.ts): the key
// is materialized on scan, held in memory only between scan and confirm/cancel
// (or lock), and never written to disk or the registry. The active wallet is
// untouched throughout — Sparrow's "Sweep Private Key" model.
//
// Typical journey (~30s): dumpprivkey on the node → paste here → Max → send to
// your own wallet. Max + send is a full sweep: the address is emptied, no
// change output, and the key is wiped.

type Step = 'key' | 'form' | 'review' | 'done'

const ALGO_LABEL: Record<AddressAlgo, string> = { ecdsa: 'ECDSA', schnorr: 'Schnorr', falcon512: 'Falcon-512' }

export function SendFromKeyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <SendFromKeyForm onClose={onClose} /> : null
}

function SendFromKeyForm({ onClose }: { onClose: () => void }) {
  const asset = useAssetLabel()
  const [step, setStep] = useState<Step>('key')
  const operation = useOperation()
  const { busy } = operation
  const sweepId = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retrySubmission, setRetrySubmission] = useState(false)

  // Key step.
  const [wif, setWif] = useState('')

  // Scan result + form / review / done.
  const [scanned, setScanned] = useState<SweepScan | null>(null)
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [sendMax, setSendMax] = useState(false)
  const [preview, setPreview] = useState<SendPreview | null>(null)
  const [txid, setTxid] = useState<string | null>(null)
  const doneId = useId()

  const cancelScan = (): void => {
    const id = sweepId.current
    sweepId.current = null
    if (id) void wallet.sweepCancel(id).catch(() => {})
  }
  const keyStep = useRef(true)
  const access = useSensitiveSession('key-input', step === 'key', () => {
    if (keyStep.current) cancelScan()
  })
  const keys = useKeyInspection(wif, step === 'key', access)
  const { inspection, keyAlgo, setKeyAlgo } = keys
  const keyFields = useFieldErrors({ key: wif.trim() === '' ? 'Enter a private key.' : keys.error })
  const available = scanned === null ? null : BigInt(scanned.availableAtomic ?? scanned.balanceAtomic)
  const amountCheck = validateAmount(amount, { available })
  const formFields = useFieldErrors({
    recipient: recipient.trim() === '' ? 'Enter a recipient address.' : null,
    amount: sendMax ? null : amount.trim() === '' ? 'Enter an amount or use Max.' : amountCheck.error,
  })
  useLayoutEffect(() => () => { cancelScan() }, [])

  // Materialize the key in main and read its balance. Nothing is stored.
  const proceed = async (): Promise<void> => {
    const ticket = access.controller.ticket()
    if (!ticket || !keyFields.submit() || !operation.start()) return
    setError(null)
    try {
      const algo = await keys.resolve()
      if (!operation.current() || !access.controller.current(ticket)) return
      if (algo === null) {
        keyFields.submit()
        return
      }
      sweepId.current = ticket.sessionId
      const result = await wallet.sweepScan(wif, ticket.sessionId, algo)
      if (!operation.current() || !access.controller.current(ticket)) {
        void wallet.sweepCancel(ticket.sessionId).catch(() => {})
        return
      }
      keyStep.current = false
      setWif('')
      setScanned(result)
      setStep('form')
    } catch (e) {
      if (access.controller.current(ticket) && !keyFields.report(e, { key: 'key' })) setError((e as Error).message)
    } finally {
      operation.finish()
    }
  }

  const review = async (): Promise<void> => {
    if (!formFields.submit() || !operation.start()) return
    const atomic = sendMax ? undefined : amountCheck.atomic?.toString()
    setError(null)
    try {
      const result = await wallet.sweepBuild(recipient.trim(), atomic, sendMax)
      if (!operation.current()) return
      setPreview(result)
      setStep('review')
    } catch (e) {
      if (operation.current() && !formFields.report(e, { recipient: 'recipient', amount: 'amount' })) setError((e as Error).message)
    } finally {
      operation.finish()
    }
  }

  const confirm = async (): Promise<void> => {
    if (!operation.start()) return
    setError(null)
    try {
      const res = await wallet.sweepConfirm()
      if (!operation.current()) return
      sweepId.current = null
      setWif('')
      setTxid(res.txid)
      setStep('done')
    } catch (e) {
      if (operation.current()) {
        setError((e as Error).message)
        if (sendRecovery(e) === 'review') { setRetrySubmission(false); setPreview(null); setStep('form') }
        else setRetrySubmission(true)
      }
    } finally {
      operation.finish()
    }
  }

  // Closing before confirm abandons the sweep — main wipes the key. After
  // 'done' the key is already gone; just close.
  const close = (): void => {
    if (operation.pending.current && step !== 'key') return
    access.controller.stop('closed'); cancelScan(); setWif('')
    onClose()
  }

  const emptyBalance = available === 0n
  const submit = (): void => {
    if (step === 'key') void proceed()
    else if (step === 'form') void review()
  }

  const footer =
    step === 'key' ? (
      <>
        <Button variant="secondary" className="sweep-action" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" className="sweep-action" disabled={busy || !access.active}>
          {busy ? 'Scanning…' : 'Continue'}
        </Button>
      </>
    ) : step === 'form' ? (
      <>
        <Button variant="secondary" className="sweep-action" disabled={busy} onClick={close}>
          Cancel
        </Button>
        <Button type="submit" className="sweep-action" disabled={busy || emptyBalance}>
          {busy ? 'Preparing…' : 'Review'}
        </Button>
      </>
    ) : step === 'review' ? (
      <>
        <Button variant="secondary" className="sweep-action" disabled={busy || retrySubmission} onClick={() => setStep('form')}>
          Back
        </Button>
        <Button className="sweep-action" disabled={busy} onClick={(event) => { if (!repeatedClick(event)) void confirm() }}>
          {busy ? 'Sending…' : retrySubmission ? 'Check again' : 'Send'}
        </Button>
      </>
    ) : (
      <Button className="sweep-action" onClick={onClose}>
        Done
      </Button>
    )

  const subtitle =
    step === 'key'
      ? 'Paste a private key and send its funds — the key is never stored'
      : step === 'form'
        ? 'The key lives in memory only until you finish; your own wallet is untouched'
        : step === 'review'
          ? 'Check the details — this cannot be undone'
          : undefined

  return (
    <Modal open busy={busy} cancelable={step === 'key'} step={step === 'key' && access.capture === 'loading' ? 'loading' : step} onClose={close} onSubmit={submit} error={step === 'key' && !access.active ? null : error}
      title="Send from a key" subtitle={subtitle} width={470} footer={<Fragment key={step}>{footer}</Fragment>}>
      <div className="sweep-body">
        {step === 'key' && (
          <>
          <SensitiveContent access={access} action="Enter private key">
            <TextArea {...secretInputProps}
              label="Private key"
              mono
              rows={3}
              required
              value={wif}
              onChange={(e) => { setWif(e.target.value); setError(null) }}
              {...keyFields.field('key')}
              onKeyDown={submitOnEnter}
              placeholder="WIF private key (e.g. from the node's dumpprivkey)"
              aria-label="Private key"
              state={error !== null ? 'error' : 'default'}
              hint="Held in memory for this flow only — nothing is written to disk."
            />
          </SensitiveContent>
            {access.active && inspection !== null && keyAlgo !== null && (
              <>
                {inspection.candidates.length > 1 && (
                  <Segmented ariaLabel="Key algorithm" value={keyAlgo} onChange={setKeyAlgo} options={inspection.candidates.map((a) => ({ value: a, label: ALGO_LABEL[a] }))} />
                )}
                <div className="sweep-box">
                  <div className="sweep-box-head">
                    <span className="sweep-label">Address of this key — confirm it is the one you expect</span>
                    {keyAlgo === 'falcon512' && (
                      <Pill tone="pq" icon={<AtomIcon size={12} />}>
                        {inspection.delegatePubkeyhash ? 'Falcon-512 owner' : 'Post-quantum'}
                      </Pill>
                    )}
                  </div>
                  <code className="sweep-address">{inspection.addresses[keyAlgo] ?? '—'}</code>
                </div>
                {inspection.delegatePubkeyhash && <DelegationNotice requiresImport delegatePubkeyhash={inspection.delegatePubkeyhash} />}
              </>
            )}
          </>
        )}

        {step === 'form' && scanned !== null && (
          <>
            {scanned.delegatePubkeyhash && <><DelegationNotice requiresImport delegatePubkeyhash={scanned.delegatePubkeyhash} /><p className="field-hint">The balance also includes returned coins on this key’s ordinary address.</p></>}
            <div className="sweep-box">
              <div className="sweep-balance">
                <span className="sweep-label">Available now</span>
                <span className="sweep-available">{formatNative(scanned.availableAtomic ?? scanned.balanceAtomic)} {asset}</span>
              </div>
              <code className="sweep-source">{scanned.address}</code>
              {scanned.nextMaturesAt !== undefined && <span className="sweep-warning">Maturing: {formatNative(scanned.maturingAtomic ?? '0')} {asset}. Next available at {new Date(scanned.nextMaturesAt * 1000).toLocaleString()}.</span>}
              {scanned.maturityUnknown && <span className="sweep-warning">Some coins are excluded because their maturity could not be verified.</span>}
            </div>
            {emptyBalance ? (
              <Alert variant="caution">
                <span>Nothing to send — this key holds no spendable {asset}. Close to finish; the key will be wiped from memory.</span>
              </Alert>
            ) : (
              <>
                <TextField label="Send to" mono required value={recipient} onChange={(e) => { setRecipient(e.target.value); setError(null) }} {...formFields.field('recipient')} placeholder="Recipient address (e.g. your own wallet)" />
                <div className="sweep-amount-row">
                  <div className="sweep-amount-field">
                    <TextField
                      label={`Amount (${asset})`}
                      mono
                      required={!sendMax}
                      {...formFields.field('amount')}
                      value={sendMax ? '' : amount}
                      disabled={sendMax}
                      onChange={(e) => {
                        setAmount(e.target.value)
                        setSendMax(false)
                        setError(null)
                      }}
                      placeholder={sendMax ? 'Entire balance (minus fee)' : '0.0'}
                    />
                  </div>
                  <Button variant={sendMax ? 'primary' : 'secondary'} className="sweep-max" disabled={busy} onClick={() => { setSendMax((m) => !m); setError(null); formFields.clear('amount') }}>
                    {sendMax ? 'Max ✓' : 'Max'}
                  </Button>
                </div>
                {sendMax && <div className="sweep-note">Sweeping the available, mature balance — the exact amount after the fee appears on review.</div>}
              </>
            )}
          </>
        )}

        {step === 'review' && preview !== null && (
          <section className="modal-summary sweep-review" aria-label="Review" tabIndex={-1}>
            <dl className="sweep-facts">
              <Fact label="To" value={preview.recipient} mono />
              <Fact label="Amount" value={`${formatNative(preview.amountAtomic)} ${asset}`} />
              <Fact label="Network fee" value={`${formatNative(preview.feeAtomic)} ${asset}`} />
              {preview.changeAtomic !== '0' && <Fact label="Change" value={`${formatNative(preview.changeAtomic)} ${asset} — returns to the key's ordinary address`} />}
              <Fact label="Signature" value={preview.signature} />
            </dl>
            {sendMax && <div className="sweep-note">All available, mature coins are sent without change. Maturing coins remain at the source address. The key is wiped after sending.</div>}
          </section>
        )}

        {step === 'done' && (
          <section className="modal-summary sweep-done" aria-labelledby={doneId} tabIndex={-1}>
            <h2 id={doneId} className="sweep-done-title">Transaction broadcast</h2>
            <div className="sweep-txid-box">
              <div className="sweep-label sweep-txid-label">Transaction id</div>
              <code className="sweep-txid">{txid ?? '—'}</code>
            </div>
            <div className="sweep-done-note">The key has been wiped from memory — nothing was stored on this device.</div>
          </section>
        )}
      </div>
    </Modal>
  )
}

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="sweep-fact">
      <dt>{label}</dt>
      <dd className={mono ? 'sweep-fact-mono' : undefined}>{value}</dd>
    </div>
  )
}
