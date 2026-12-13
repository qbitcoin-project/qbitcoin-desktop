import { useEffect, useState, type FormEvent } from 'react'
import { hasTouchIdEntry, refreshTouchId, useTouchIdStatus } from '../components/WalletTouchId'
import { SensitiveContent, secretInputProps } from '../components/SensitiveContent'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import { useOperation } from '../lib/useOperation'
import { newPasswordErrors } from '../lib/newPassword'
import { passwordError } from '../lib/passwordError'
import { useFieldErrors } from '../lib/useFieldErrors'
import { wallet } from '../lib/wallet'
import { Button, Logo, PasswordField, PasswordStrength, Screen, Subtitle, TextArea, TextField, Title } from '../ui'
import './Unlock.css'

const submitWith = (run: () => Promise<void>) => (event: FormEvent): void => {
  event.preventDefault()
  void run()
}

// The lock screen. Shown when a vault exists but is sealed — on launch, and when the
// main process auto-locks after inactivity. Unlocking is delegated to main. A "forgot
// password" path re-creates the wallet from its recovery phrase + a new password: with
// the same phrase this is non-destructive (the app-data key is seed-derived).
export function Unlock({ onUnlocked }: { onUnlocked: (offer?: boolean) => void }) {
  const [view, setView] = useState<'unlock' | 'restore'>('unlock')
  const [restored, setRestored] = useState(false)
  return view === 'unlock' ? <UnlockForm restored={restored} onUnlocked={onUnlocked} onForgot={() => { setRestored(false); setView('restore') }} /> : <RestoreForm onRestored={() => { setRestored(true); setView('unlock') }} onBack={() => setView('unlock')} />
}

function UnlockForm({ onUnlocked, onForgot, restored }: { onUnlocked: (offer?: boolean) => void; onForgot: () => void; restored: boolean }) {
  const [pw, setPw] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const biometric = useTouchIdStatus()
  const [method, setMethod] = useState<'automatic' | 'password' | 'failed'>('automatic')
  // Once macOS takes over during lockout, follow its availability on return.
  // An explicit password choice or a password already being typed stays put.
  useEffect(() => {
    if (method === 'failed' && biometric?.availability === 'lockout') setMethod('automatic')
  }, [biometric?.availability, method])
  const op = useOperation()
  const pending = op.pending
  useEffect(() => () => { if (pending.current) void window.walletTouchId?.cancel().catch(() => {}) }, [pending])
  const offer = biometric?.enabled && biometric.availability === 'available' && !biometric.needsSetup && method === 'automatic'
  async function touch(): Promise<void> {
    if (!window.walletTouchId || !op.start()) return
    setErrorMsg(null)
    try {
      const result = await window.walletTouchId.unlock()
      if (!op.current()) return
      if (result === 'unlocked') onUnlocked()
      else if (result === 'password-required') setMethod('failed')
    } catch {
      if (op.current()) setMethod('failed')
    } finally { op.finish(); refreshTouchId() }
  }

  const fields = useFieldErrors({ password: pw === '' ? 'Enter your password.' : null })
  const password = fields.field('password')

  async function submit(): Promise<void> {
    if (busy || !fields.submit()) return
    setBusy(true)
    setErrorMsg(null)
    try {
      await wallet.unlock(pw)
      setPw('')
      if (op.current()) {
        const setup = await hasTouchIdEntry()
        if (op.current()) onUnlocked(setup)
      }
    } catch (e) {
      setErrorMsg(passwordError(e))
      setPw('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen center>
      <div style={{ maxWidth: 360, width: '100%', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Logo size={46} />
        <div style={{ marginTop: 18 }}>
          <Title>Welcome back</Title>
        </div>
        <Subtitle>{offer ? 'Use Touch ID to unlock this wallet.' : restored ? 'Wallet restored. Enter your new password to unlock.' : 'Enter your password to unlock.'}</Subtitle>
        {offer ? <div style={{ width: '100%', marginTop: 22 }}>
          <Button fullWidth size="cta" disabled={op.busy} onClick={() => void touch()}>{op.busy ? 'Waiting for Touch ID…' : 'Unlock with Touch ID'}</Button>
          <button type="button" className="unlock-link" onClick={() => {
            if (op.pending.current) void window.walletTouchId?.cancel().catch(() => {})
            setErrorMsg(null); setMethod('password')
          }}>Use password</button>
        </div> : <form className="unlock-form" noValidate onSubmit={submitWith(submit)}>
        <div className="unlock-password">
          <TextField
            type="password"
            required
            autoComplete="current-password"
            spellCheck={false}
            value={pw}
            onChange={(e) => { setMethod('password'); setPw(e.target.value) }}
            autoFocus
            placeholder="Password"
            aria-label="Password"
            state={password.error === null && errorMsg !== null ? 'error' : 'default'}
            hint={password.error === null ? errorMsg ?? undefined : undefined}
            {...password}
          />
        </div>
        <Button type="submit" fullWidth size="cta" disabled={busy} className="unlock-action">
          Unlock
        </Button>
        <button type="button" disabled={busy} onClick={onForgot} className="unlock-link">
          Forgot password? Restore from recovery phrase
        </button>
        </form>}
      </div>
    </Screen>
  )
}

function RestoreForm({ onRestored, onBack }: { onRestored: () => void; onBack: () => void }) {
  const [phrase, setPhrase] = useState('')
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const operation = useOperation()
  const { busy } = operation
  const access = useSensitiveSession('seed-input')
  const back = (): void => {
    if (operation.pending.current) return
    access.controller.stop('closed'); setPhrase(''); setPw(''); setConfirm(''); onBack()
  }
  const fields = useFieldErrors({ phrase: phrase.trim() === '' ? 'Enter your recovery phrase.' : null, ...newPasswordErrors(pw, confirm) })
  const phraseField = fields.field('phrase')

  async function submit(): Promise<void> {
    if (!access.controller.ticket() || !fields.submit() || !operation.start()) return
    setError(null)
    try {
      await wallet.restoreWallet(phrase, pw)
      if (!operation.current()) return
      setPhrase(''); setPw(''); setConfirm(''); access.controller.stop('completed')
      onRestored()
    } catch (e) {
      if (operation.current()) setError(e instanceof Error && e.message !== '' ? e.message : 'Could not restore from that phrase.')
    } finally {
      operation.finish()
    }
  }

  return (
    <Screen center>
      <div style={{ maxWidth: 380, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Logo size={40} />
        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <Title>Restore wallet</Title>
        </div>
        <Subtitle>Enter your recovery phrase and choose a new password.</Subtitle>
        <SensitiveContent access={access} action="Enter recovery phrase" layout="screen">
          <form noValidate onSubmit={submitWith(submit)}>
            <div className="unlock-restore">
              <TextArea {...secretInputProps}
                required
                label="Recovery phrase"
                mono
                rows={3}
                value={phrase}
                onChange={(e) => { setPhrase(e.target.value); setError(null) }}
                placeholder="word1 word2 … (12 or 24 words)"
                aria-label="Recovery phrase"
                state={error !== null ? 'error' : 'default'}
                hint={phraseField.error !== null ? undefined : 'Re-creates your wallet on this device. Use the phrase for this wallet.'}
                {...phraseField}
              />
              <div>
                <PasswordField required autoComplete="new-password" label="New password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" aria-label="New password" {...fields.field('password')} />
                {pw.length > 0 && <PasswordStrength password={pw} />}
              </div>
              <PasswordField required autoComplete="new-password" label="Confirm password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter password" aria-label="Confirm password" {...fields.field('confirm')} />
            </div>
            <Button type="submit" fullWidth size="cta" disabled={busy} className="unlock-action">
              {busy ? 'Restoring…' : 'Restore wallet'}
            </Button>
          </form>
        </SensitiveContent>
        {busy && <p role="status">Restoring wallet…</p>}
        {error !== null && <p role="alert" className="field-hint field-hint--error">{error}</p>}
        <button type="button" disabled={busy} onClick={back} className="unlock-link">
          Back to unlock
        </button>
      </div>
    </Screen>
  )
}
