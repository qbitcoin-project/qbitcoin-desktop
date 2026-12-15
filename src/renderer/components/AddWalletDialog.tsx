import { useId, useState } from 'react'
import type { AddressAlgo, WatchInput } from '../../shared/protocol'
import { NewWalletPhrase, NewWalletQuiz, useNewWallet } from './NewWalletSteps'
import { SensitiveContent, secretInputProps } from './SensitiveContent'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import { useKeyInspection } from '../lib/useKeyInspection'
import { DelegationNotice } from './DelegationNotice'
import { useOperation } from '../lib/useOperation'
import { useFieldErrors } from '../lib/useFieldErrors'
import { brand } from '../brand'
import { resetWalletData, setWallets, useWallets } from '../lib/walletData'
import { wallet } from '../lib/wallet'
import { useFixedStakingAddresses } from '../lib/fixedStakingAddresses'
import { Alert, AtomIcon, Button, Modal, PasswordField, Pill, Segmented, TextArea, TextField, submitOnEnter } from '../ui'
import './AddWalletDialog.css'

type Mode = 'new' | 'seed' | 'key' | 'watch'
type Kind = 'descriptor' | 'xpub' | 'addresses'

const MODES: { value: Mode; label: string }[] = [
  { value: 'new', label: 'New wallet' },
  { value: 'seed', label: 'Recovery phrase' },
  { value: 'key', label: 'Private key' },
  { value: 'watch', label: 'Watch-only' },
]

const SUBTITLE: Record<Exclude<Mode, 'new'>, string> = {
  seed: 'Import a wallet from its recovery phrase — its seed is stored encrypted on this device',
  key: 'Import a single private key — one fixed address, stored encrypted on this device',
  watch: "Follow a wallet's balance without its keys",
}

const EMPTY: Record<Kind | 'seed' | 'key', string> = {
  seed: 'Enter your recovery phrase.',
  key: 'Enter a private key.',
  descriptor: 'Enter a watch descriptor.',
  xpub: 'Enter an account xpub.',
  addresses: 'Enter at least one address.',
}

const STEP_TITLE = {
  name: 'Step 1 of 3: name your new wallet',
  phrase: 'Step 2 of 3: save its recovery phrase',
  confirm: 'Step 3 of 3: enter three words from the phrase you saved',
}

const ALGO_LABEL: Record<AddressAlgo, string> = { ecdsa: 'ECDSA', schnorr: 'Schnorr', falcon512: 'Falcon-512' }

const KINDS: { value: Kind; label: string }[] = [
  { value: 'descriptor', label: 'Descriptor' },
  { value: 'xpub', label: 'Account xpub' },
  { value: 'addresses', label: 'Addresses' },
]

const PLACEHOLDER: Record<Kind, string> = {
  descriptor: 'Paste the watch descriptor exported from the source wallet',
  xpub: 'xpub…',
  addresses: `One ${brand.assetName} address per line`,
}

const HELP: Record<Kind, string> = {
  descriptor: 'Follows ordinary classical and Falcon branches.',
  xpub: 'An account-level xpub — follows the classical branch only.',
  addresses: 'Watches exactly the addresses you paste, one per line.',
}

function toInput(kind: Kind, text: string): WatchInput {
  if (kind === 'xpub') return { kind: 'xpub', xpub: text.trim() }
  if (kind === 'addresses') return { kind: 'addresses', addresses: text.split(/\r?\n/) }
  return { kind: 'descriptor', text: text.trim() }
}

// Add a wallet: a new one with its own recovery phrase, a second seed or a single key
// imported from a backup, or a watch-only source (descriptor/xpub/addresses).
// Presentational shell around the main-process add calls; validation errors surface
// inline. Fields reset each time the dialog opens, and the new wallet is switched to
// on success.
export function AddWalletDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <AddWalletForm onClose={onClose} /> : null
}

function AddWalletForm({ onClose }: { onClose: () => void }) {
  const wallets = useWallets()
  const fixedStaking = useFixedStakingAddresses()
  const [mode, setMode] = useState<Mode>('new')
  const [kind, setKind] = useState<Kind>('descriptor')
  const [label, setLabel] = useState('')
  const [text, setText] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const operation = useOperation()
  const { busy } = operation
  const access = useSensitiveSession(mode === 'key' ? 'key-input' : 'seed-input', mode === 'seed' || mode === 'key')
  const keys = useKeyInspection(text, mode === 'key', access)
  const { inspection, keyAlgo, setKeyAlgo } = keys
  const fields = useFieldErrors({ text: mode === 'new' ? null : text.trim() === '' ? EMPTY[mode === 'watch' ? kind : mode] : mode === 'key' ? keys.error : null })
  const source = fields.field('text')
  const edit = (value: string): void => { setText(value); setError(null) }
  const flow = useNewWallet(mode === 'new')
  const stepId = useId()
  const step = mode === 'new' ? flow.step : 'name'

  const close = (): void => {
    if (operation.pending.current) return
    access.controller.stop('closed'); flow.reset('closed'); setText(''); setPassphrase(''); onClose()
  }
  const changeMode = (value: Mode): void => {
    if (operation.pending.current) return
    access.controller.stop('mode'); flow.reset('mode'); fields.reset(); setText(''); setPassphrase(''); setError(null); setMode(value)
  }

  const add = async (): Promise<void> => {
    if (mode === 'new' ? !flow.verify() : (mode !== 'watch' && !access.controller.ticket()) || !fields.submit()) return
    if (!operation.start()) return
    setError(null)
    try {
      const algo = mode === 'key' ? await keys.resolve() : null
      if (!operation.current()) return
      if (mode === 'key' && algo === null) {
        fields.submit()
        return
      }
      const before = wallets.map((w) => w.id)
      const list =
        mode === 'new'
          ? await wallet.addSeedWallet(label.trim() === '' ? 'New wallet' : label, flow.mnemonic)
          : mode === 'seed'
            ? await wallet.addSeedWallet(label, text, passphrase === '' ? undefined : passphrase)
            : mode === 'key'
              ? await wallet.addKeyWallet(label, text, algo ?? undefined)
              : await wallet.addWatchWallet(label, toInput(kind, text))
      if (!operation.current()) return
      setText(''); setPassphrase(''); access.controller.stop('completed')
      // Switch to the wallet we just added (the id that wasn't present before).
      const created = list.find((w) => !before.includes(w.id))
      if (created !== undefined) {
        const switched = await wallet.switchWallet(created.id)
        if (!operation.current()) return
        setWallets(switched)
        resetWalletData()
      } else {
        setWallets(list)
      }
      onClose()
    } catch (e) {
      if (operation.current() && !fields.report(e, { phrase: 'text', key: 'text', source: 'text' })) setError((e as Error).message)
    } finally {
      operation.finish()
    }
  }

  const footer = (
    <>
      {step === 'name' ? (
        <Button variant="secondary" className="modal-action" disabled={busy} onClick={close}>
          Cancel
        </Button>
      ) : (
        <Button variant="secondary" className="modal-action" disabled={busy} onClick={flow.back}>
          Back
        </Button>
      )}
      {mode !== 'new' ? (
        <Button type="submit" className="modal-action" disabled={busy || (mode !== 'watch' && !access.active)}>
          {busy ? 'Adding…' : 'Add wallet'}
        </Button>
      ) : step === 'confirm' ? (
        <Button type="submit" className="modal-action" disabled={busy}>
          {busy ? 'Creating…' : 'Create wallet'}
        </Button>
      ) : (
        <Button type="submit" className="modal-action" disabled={step === 'phrase' && !flow.revealed}>
          Continue
        </Button>
      )}
    </>
  )

  const subtitle =
    mode !== 'new'
      ? SUBTITLE[mode]
      : STEP_TITLE[step]
  const submit = (): void => {
    if (mode !== 'new' || step === 'confirm') void add()
    else if (step === 'name') flow.start()
    else flow.next()
  }
  const name = <TextField label="Name" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={mode === 'watch' || mode === 'key' ? 'e.g. Cold vault' : 'e.g. Savings'} aria-label="Wallet name" />
  return (
    <Modal open busy={busy} step={flow.step} onClose={close} onSubmit={submit} error={error} title="Add wallet" subtitle={<span id={stepId}>{subtitle}</span>} width={520} footer={footer}>
      <div className="form-fields">
        {step === 'name' && <div className="wallet-modes"><Segmented options={MODES} value={mode} onChange={changeMode} ariaLabel="Wallet type" /></div>}
        {mode !== 'new' && name}
        {mode === 'new' ? (
          <div className="new-wallet-step" role="group" aria-labelledby={stepId}>
            {step === 'confirm' ? <NewWalletQuiz flow={flow} /> : step === 'phrase' ? <NewWalletPhrase flow={flow} /> : (
              <>
                {name}
                <Alert variant="caution">
                  This wallet gets its own recovery phrase. The phrases of your other wallets do <strong>not</strong> restore it.
                </Alert>
              </>
            )}
          </div>
        ) : mode === 'seed' ? (
          <SensitiveContent access={access} action="Enter recovery phrase">
            <TextArea {...secretInputProps}
              label="Recovery phrase"
              mono
              rows={3}
              required
              value={text}
              onChange={(e) => edit(e.target.value)}
              {...source}
              placeholder="word1 word2 … (12 or 24 words)"
              state={error !== null ? 'error' : 'default'}
              hint="The 12- or 24-word phrase of the wallet to import."
            />
            <PasswordField {...secretInputProps} label="Passphrase (optional)" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="BIP39 passphrase, if the wallet uses one" aria-label="BIP39 passphrase (optional)" />
          </SensitiveContent>
        ) : mode === 'key' ? (
          <>
          <SensitiveContent access={access} action="Enter private key">
            <TextArea {...secretInputProps}
              label="Private key"
              mono
              rows={3}
              required
              value={text}
              onChange={(e) => edit(e.target.value)}
              {...source}
              onKeyDown={submitOnEnter}
              placeholder="WIF private key (e.g. from the node's dumpprivkey)"
              state={error !== null ? 'error' : 'default'}
              hint="One key = one fixed address. Change from sends returns to that same address."
            />
          </SensitiveContent>
            {access.active && inspection !== null && keyAlgo !== null && (
              <>
                {inspection.candidates.length > 1 && (
                  <Segmented ariaLabel="Key algorithm" value={keyAlgo} onChange={setKeyAlgo} options={inspection.candidates.map((a) => ({ value: a, label: ALGO_LABEL[a] }))} />
                )}
                <div style={{ background: 'var(--well)', border: '1px solid var(--border)', borderRadius: 12, padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-500)' }}>Address to watch — confirm it is the one you expect</span>
                    {keyAlgo === 'falcon512' && (
                      <Pill tone="pq" icon={<AtomIcon size={12} />}>
                        {inspection.delegatePubkeyhash ? 'Falcon-512 owner' : 'Post-quantum'}
                      </Pill>
                    )}
                  </div>
                  <code style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-700)', lineHeight: 1.5, wordBreak: 'break-all' }}>{inspection.addresses[keyAlgo] ?? '—'}</code>
                </div>
                {inspection.delegatePubkeyhash && <DelegationNotice delegatePubkeyhash={inspection.delegatePubkeyhash} />}
              </>
            )}
            {access.active && <Alert variant="caution">
                <span>
                Your recovery phrase does <strong>not</strong> back up this wallet — keep a separate backup of the key itself. Anyone holding the key can spend these funds.
              </span>
              </Alert>}
          </>
        ) : (
          <>
            <Segmented options={KINDS} value={kind} onChange={(value) => { fields.reset(); setKind(value) }} ariaLabel="Watch source type" />
            {kind === 'xpub' ? (
              <TextField
                label="Account xpub"
                mono
                required
                value={text}
                onChange={(e) => edit(e.target.value)}
                {...source}
                placeholder={PLACEHOLDER[kind]}
                state={error !== null ? 'error' : 'default'}
                hint={HELP[kind]}
              />
            ) : (
              <TextArea
                label={kind === 'descriptor' ? 'Watch descriptor' : 'Addresses'}
                mono
                rows={kind === 'descriptor' ? 4 : 6}
                required
                value={text}
                onChange={(e) => edit(e.target.value)}
                {...source}
                placeholder={PLACEHOLDER[kind]}
                state={error !== null ? 'error' : 'default'}
                hint={kind === 'descriptor' && fixedStaking ? `${HELP.descriptor} Fixed HD staking addresses are not included.` : HELP[kind]}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
