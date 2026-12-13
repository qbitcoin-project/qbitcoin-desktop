import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { brand } from '../brand'
import { hasTouchIdEntry } from '../components/WalletTouchId'
import { RecoveryPhrase } from '../components/RecoveryPhrase'
import { SensitiveContent, secretInputProps } from '../components/SensitiveContent'
import { newPasswordErrors } from '../lib/newPassword'
import { pickThree, wordError, wordMatches } from '../lib/phraseQuiz'
import { useFieldErrors } from '../lib/useFieldErrors'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import { useOperation } from '../lib/useOperation'
import { wallet } from '../lib/wallet'
import { AtomIcon, Button, CheckIcon, ChevLeftIcon, Checkbox, CopyIcon, EyeIcon, Logo, PasswordField, PasswordStrength, Screen, ShieldIcon, Subtitle, TextArea, TextField, Title } from '../ui'
import './Onboarding.css'

// Onboarding is a self-contained step machine. The vault is created in the main
// process via window.wallet.create() — for a NEW wallet at the moment the user
// confirms their backup; for an IMPORT when they set a password on the entered
// phrase. The mnemonic/password live only in this component's transient state and
// are never persisted in the renderer.
type Step = 'welcome' | 'password' | 'seed' | 'confirm' | 'import' | 'done'
type Mode = 'create' | 'import'

const SLOTS = ['first', 'second', 'third'] as const

export function Onboarding({ onComplete }: { onComplete: (offer?: boolean) => void }) {
  const [step, setStep] = useState<Step>('welcome')
  const [mode, setMode] = useState<Mode>('create')
  const [pw, setPw] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [mnemonic, setMnemonic] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [ack, setAck] = useState(false)
  const [confirmIdx, setConfirmIdx] = useState<number[]>([])
  const [confirmVals, setConfirmVals] = useState<string[]>(['', '', ''])
  const [importText, setImportText] = useState('')
  const [checked, setChecked] = useState<{ readonly text: string; readonly valid: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const operation = useOperation()
  const { busy } = operation
  const generating = useRef(false)
  const validation = useRef(0)
  const words = useMemo(() => (mnemonic ? mnemonic.split(' ') : []), [mnemonic])
  const importNormalized = importText.trim().replace(/\s+/g, ' ')
  const importChecked = checked?.text === importNormalized ? checked.valid : null
  const importValid = importChecked === true
  const answerError = (slot: number): string | null => {
    const position = confirmIdx[slot]
    return position === undefined ? null : wordError(position, confirmVals[slot] ?? '', words[position] ?? '')
  }
  const passwords = useFieldErrors(newPasswordErrors(pw, pwConfirm))
  const savedCheck = useFieldErrors({ saved: ack ? null : 'Confirm that you saved the words.' })
  const quiz = useFieldErrors({ first: answerError(0), second: answerError(1), third: answerError(2) })
  const imported = useFieldErrors({
    phrase: importNormalized === '' ? 'Enter your recovery phrase.' : importChecked === false ? 'That is not a valid 12-word recovery phrase.' : null,
  })
  const phraseField = imported.field('phrase')
  // The confirm step shows no secret — the user types three words from their own
  // backup — so it runs without a sensitive session: no timer, no capture shield.
  const access = useSensitiveSession(step === 'import' ? 'seed-input' : 'onboarding', step === 'seed' || step === 'import', () => {
    setRevealed(false); setAck(false); generating.current = false; savedCheck.reset()
    validation.current++
  })
  function clearDraft(): void {
    setMnemonic(''); setImportText(''); setChecked(null); setPw(''); setPwConfirm('')
    setConfirmVals(['', '', '']); setConfirmIdx([]); setRevealed(false); setAck(false)
    passwords.reset(); savedCheck.reset(); quiz.reset(); imported.reset()
  }
  function cancel(): void {
    if (operation.pending.current) return
    access.controller.stop('closed'); clearDraft(); setError(null); setStep('welcome')
  }
  async function showPhrase(): Promise<void> {
    const ticket = access.controller.ticket()
    if (!ticket || generating.current) return
    generating.current = true
    setError(null)
    try {
      const phrase = mnemonic || await wallet.generateMnemonic(ticket.sessionId)
      if (!access.controller.current(ticket)) return
      setMnemonic(phrase); setRevealed(true)
    } catch {
      if (access.controller.current(ticket)) setError('Could not prepare the recovery phrase. Try again.')
    } finally { if (access.controller.current(ticket)) generating.current = false }
  }

  async function seal(phrase: string): Promise<void> {
    if (!operation.start()) return
    setError(null)
    try {
      await wallet.create(phrase, pw)
      if (!operation.current()) return
      clearDraft()
      access.controller.stop('completed')
      if (await hasTouchIdEntry()) {
        if (operation.current()) onComplete(true)
      } else if (operation.current()) setStep('done')
    } catch (e) {
      if (operation.current()) setError((e as Error).message)
    } finally {
      operation.finish()
    }
  }

  async function pwContinue(): Promise<void> {
    if (busy || !passwords.submit()) return
    if (mode === 'create') {
      setRevealed(false)
      setAck(false)
      setStep('seed')
    } else {
      await seal(importNormalized)
    }
  }

  function startConfirm(): void {
    if (!access.controller.ticket() || !revealed || !savedCheck.submit()) return
    access.controller.stop('step')
    setConfirmIdx(pickThree(words.length))
    setConfirmVals(['', '', ''])
    quiz.reset()
    setStep('confirm')
  }

  function confirmPhrase(): void {
    if (busy || confirmIdx.length !== SLOTS.length || !quiz.submit()) return
    void seal(mnemonic)
  }

  useEffect(() => {
    if (step !== 'import' || !access.active || importNormalized === '') return
    const ticket = access.controller.ticket()
    const request = ++validation.current
    const timer = setTimeout(() => {
      void wallet.validateMnemonic(importNormalized).then((valid) => {
        if (request === validation.current && access.controller.current(ticket)) setChecked({ text: importNormalized, valid })
      }).catch(() => {})
    }, 200)
    return () => { clearTimeout(timer) }
  }, [step, importNormalized, access.active, access.controller])

  async function importContinue(): Promise<void> {
    const ticket = access.controller.ticket()
    if (!ticket || !imported.submit()) return
    if (!importValid) {
      if (!operation.start()) return
      const request = ++validation.current
      let valid = false
      try {
        valid = await wallet.validateMnemonic(importNormalized)
      } catch { /* reported as an invalid phrase */ } finally {
        operation.finish()
      }
      if (request !== validation.current || !access.controller.current(ticket)) return
      flushSync(() => setChecked({ text: importNormalized, valid }))
      if (!valid) {
        imported.submit()
        return
      }
    }
    access.controller.stop('step')
    setStep('password')
  }

  const submit = (run: () => void | Promise<void>) => (event: FormEvent): void => {
    event.preventDefault()
    void run()
  }

  function back(): void {
    if (operation.pending.current) return
    access.controller.stop('step')
    setError(null)
    if (step === 'password') cancel()
    else if (step === 'seed') setStep('password')
    else if (step === 'confirm') setStep('seed')
    else if (step === 'import') cancel()
  }

  return (
    <Screen center>
      {step !== 'welcome' && step !== 'done' && (
        <Button variant="ghost" disabled={busy} onClick={back} style={{ position: 'absolute', top: 16, left: 16, height: 34, padding: '0 12px 0 7px', fontWeight: 500, gap: 5 }}>
          <ChevLeftIcon size={18} />
          Back
        </Button>
      )}

      <div style={{ width: '100%' }}>
        {step === 'welcome' && (
          <div style={{ maxWidth: 380, margin: '0 auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <Logo size={54} />
            <div style={{ marginTop: 20 }}>
              <Title size={26}>{brand.productName}</Title>
            </div>
            <Subtitle>{brand.tagline}</Subtitle>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11, width: '100%', marginTop: 32 }}>
              <Button
                fullWidth
                size="cta"
                onClick={() => {
                  setMode('create')
                  setStep('password')
                }}
              >
                Create a new wallet
              </Button>
              <Button
                fullWidth
                size="cta"
                variant="secondary"
                onClick={() => {
                  setMode('import')
                  setStep('import')
                }}
              >
                I already have a wallet
              </Button>
            </div>
          </div>
        )}

        {step === 'password' && (
          <form className="onboarding-step" noValidate onSubmit={submit(pwContinue)}>
            <Title>Set a password</Title>
            <Subtitle>This password unlocks the app on this device. It isn&apos;t your recovery — your 12-word phrase is what restores the wallet.</Subtitle>
            <div className="onboarding-field">
              <PasswordField required autoComplete="new-password" label="Password" value={pw} onChange={(e) => { setPw(e.target.value); setError(null) }} placeholder="At least 8 characters" aria-label="Password" {...passwords.field('password')} />
            </div>
            <PasswordStrength password={pw} />
            <div className="onboarding-field onboarding-field--next">
              <PasswordField required autoComplete="new-password" label="Confirm password" value={pwConfirm} onChange={(e) => { setPwConfirm(e.target.value); setError(null) }} placeholder="Re-enter your password" aria-label="Confirm password" {...passwords.field('confirm')} />
            </div>
            <div className="onboarding-note">We can&apos;t recover this password for you.</div>
            {error && <div role="alert" className="field-hint field-hint--error">{error}</div>}
            <Button type="submit" fullWidth size="cta" disabled={busy} className="onboarding-action">
              {mode === 'import' ? (busy ? 'Restoring…' : 'Restore wallet') : 'Continue'}
            </Button>
          </form>
        )}

        {step === 'seed' && (
          <div style={{ maxWidth: 480, margin: '0 auto' }}>
            <Title>Save your recovery phrase</Title>
            <Subtitle>If you lose this device, these 12 words restore your wallet anywhere. Write them on paper. Don&apos;t screenshot.</Subtitle>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 14, padding: '8px 12px', borderRadius: 9, background: 'color-mix(in srgb, var(--warning) 13%, transparent)', color: 'var(--warning)', width: 'fit-content', fontSize: 12.5, fontWeight: 600 }}>
              <ShieldIcon size={16} />
              Don&apos;t share these with anyone
            </div>
            {!access.active && <RecoveryPhrase words={[]} shown={false} />}
            <SensitiveContent access={access} action="Show recovery phrase" layout="screen" onStart={() => void showPhrase()}>
              <RecoveryPhrase words={words} shown={revealed} />
              {!revealed && error && <Button fullWidth onClick={() => void showPhrase()} style={{ marginTop: 12 }}><EyeIcon size={16} />Try again</Button>}
              {error && <div role="alert" className="field-hint field-hint--error">{error}</div>}
              <p style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--pq)' }}><AtomIcon size={15} /> These words protect both your classical and post-quantum addresses.</p>
              <div className="onboarding-saved">
                <Checkbox required label="I've saved these words somewhere safe" checked={ack} onChange={(e) => setAck(e.target.checked)} {...savedCheck.field('saved')} />
              </div>
              <Button fullWidth size="cta" disabled={!revealed} onClick={startConfirm} className="onboarding-action onboarding-action--near">
                I&apos;ve written it down
              </Button>
            </SensitiveContent>
          </div>
        )}

        {step === 'confirm' && (
          <form className="onboarding-step" noValidate onSubmit={submit(confirmPhrase)}>
            <Title>Confirm your phrase</Title>
            <Subtitle>Just to be sure you saved it — enter these three words from your phrase.</Subtitle>
            <div className="onboarding-quiz">
              {confirmIdx.map((wi, i) => {
                const val = confirmVals[i] ?? ''
                const matched = wordMatches(val, words[wi] ?? '')
                return (
                  <TextField
                    {...secretInputProps}
                    key={wi}
                    mono
                    required
                    label={`Word #${wi + 1}`}
                    value={val}
                    onChange={(e) => setConfirmVals((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                    placeholder="Type the word"
                    aria-label={`Word ${wi + 1}`}
                    state={matched ? 'success' : 'default'}
                    hint={matched ? <span className="onboarding-match"><CheckIcon size={13} />Matches</span> : undefined}
                    {...quiz.field(SLOTS[i]!)}
                  />
                )
              })}
            </div>
            <Button type="submit" fullWidth size="cta" disabled={busy} className="onboarding-action">
              {busy ? 'Creating…' : 'Confirm'}
            </Button>
            {busy && <p role="status">Creating wallet…</p>}
            {error && <p role="alert" className="field-hint field-hint--error">{error}</p>}
          </form>
        )}

        {step === 'import' && (
          <div className="onboarding-step onboarding-step--wide">
            <Title>Restore your wallet</Title>
            <Subtitle>Enter the 12-word recovery phrase from your other device, separated by spaces.</Subtitle>
            <SensitiveContent access={access} action="Enter recovery phrase" layout="screen">
              <form noValidate onSubmit={submit(importContinue)}>
                <div className="onboarding-phrase">
                  <TextArea
                    {...secretInputProps}
                    required
                    label="Recovery phrase"
                    mono
                    rows={4}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder="word1  word2  word3  …"
                    aria-label="Recovery phrase"
                    state={importValid ? 'success' : 'default'}
                    hint={phraseField.error !== null ? undefined : importValid ? 'Valid recovery phrase' : 'Enter your 12 words, separated by spaces.'}
                    style={{ minHeight: 120, borderRadius: 12 }}
                    {...phraseField}
                  />
                  <button
                    type="button"
                    className="onboarding-paste"
                    onClick={() => {
                      const ticket = access.controller.ticket()
                      void navigator.clipboard.readText().then((text) => {
                        if (!access.controller.current(ticket)) return
                        setImportText(text)
                        imported.clear('phrase')
                      }).catch(() => {})
                    }}
                  >
                    <CopyIcon size={14} />
                    Paste
                  </button>
                </div>
                <Button type="submit" fullWidth size="cta" disabled={busy} className="onboarding-action onboarding-action--mid">
                  Continue
                </Button>
              </form>
            </SensitiveContent>
          </div>
        )}

        {step === 'done' && (
          <div style={{ maxWidth: 380, margin: '0 auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 64, height: 64, borderRadius: '50%', background: 'color-mix(in srgb, var(--success) 18%, transparent)', color: 'var(--success)' }}>
              <CheckIcon size={32} />
            </span>
            <div style={{ marginTop: 20 }}>
              <Title size={24}>You&apos;re all set</Title>
            </div>
            <Subtitle>Your wallet is ready — secured with Falcon-512 post-quantum keys.</Subtitle>
            <Button fullWidth size="cta" onClick={() => onComplete()} style={{ marginTop: 28 }}>
              Open my wallet
            </Button>
          </div>
        )}
      </div>
    </Screen>
  )
}
