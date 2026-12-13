import { useMemo, useRef, useState } from 'react'
import { pickThree, wordError } from '../lib/phraseQuiz'
import { useFieldErrors } from '../lib/useFieldErrors'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import { wallet } from '../lib/wallet'
import { Button, Checkbox, ErrorMessage, TextField } from '../ui'
import { RecoveryPhrase } from './RecoveryPhrase'
import { SensitiveContent, secretInputProps } from './SensitiveContent'

type NewWalletStep = 'name' | 'phrase' | 'confirm'

const SLOTS = ['first', 'second', 'third'] as const
const NO_ANSWERS: readonly string[] = ['', '', '']

export function useNewWallet(enabled: boolean) {
  const [step, setStep] = useState<NewWalletStep>('name')
  const [mnemonic, setMnemonic] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [positions, setPositions] = useState<readonly number[]>([])
  const [answers, setAnswers] = useState(NO_ANSWERS)
  const generating = useRef(false)
  const words = useMemo(() => (mnemonic === '' ? [] : mnemonic.split(' ')), [mnemonic])
  const answerError = (slot: number): string | null => {
    const position = positions[slot]
    return position === undefined ? null : wordError(position, answers[slot] ?? '', words[position] ?? '')
  }
  const savedCheck = useFieldErrors({ saved: saved ? null : 'Confirm that you saved the words.' })
  const quiz = useFieldErrors({ first: answerError(0), second: answerError(1), third: answerError(2) })
  const access = useSensitiveSession('onboarding', enabled && step !== 'confirm', () => {
    setRevealed(false); setSaved(false); setFailed(false); generating.current = false; savedCheck.reset()
  })

  const show = async (): Promise<void> => {
    const ticket = access.controller.ticket()
    if (ticket === null || generating.current) return
    generating.current = true
    setFailed(false)
    try {
      const phrase = mnemonic !== '' ? mnemonic : await wallet.generateMnemonic(ticket.sessionId)
      if (!access.controller.current(ticket)) return
      setMnemonic(phrase); setRevealed(true)
    } catch {
      if (access.controller.current(ticket)) setFailed(true)
    } finally {
      if (access.controller.current(ticket)) generating.current = false
    }
  }

  return {
    step, access, words, mnemonic, revealed, failed, saved, positions, answers,
    show,
    setSaved,
    savedField: savedCheck.field('saved'),
    setAnswer: (slot: number, value: string): void => setAnswers((prev) => prev.map((answer, i) => (i === slot ? value : answer))),
    answerField: (slot: number) => quiz.field(SLOTS[slot]!),
    start: (): void => setStep('phrase'),
    next: (): void => {
      if (!revealed || access.controller.ticket() === null || !savedCheck.submit()) return
      setPositions(pickThree(words.length)); setAnswers(NO_ANSWERS); quiz.reset()
      setStep('confirm')
      access.controller.stop('step')
    },
    back: (): void => {
      if (step === 'phrase') access.controller.stop('step')
      setAnswers(NO_ANSWERS); quiz.reset(); setStep(step === 'confirm' ? 'phrase' : 'name')
    },
    verify: (): boolean => positions.length === SLOTS.length && quiz.submit(),
    reset: (reason: string): void => {
      access.controller.stop(reason)
      setMnemonic(''); setPositions([]); setAnswers(NO_ANSWERS); quiz.reset(); setStep('name')
    },
  }
}
type NewWalletFlow = ReturnType<typeof useNewWallet>

export function NewWalletPhrase({ flow }: { flow: NewWalletFlow }) {
  return (
    <SensitiveContent access={flow.access} action="Show recovery phrase" onStart={() => void flow.show()}>
      <div className="new-wallet-phrase">
        <RecoveryPhrase words={flow.words} shown={flow.revealed} />
        {flow.failed && (
          <>
            <div role="alert" className="field-error"><ErrorMessage text="Could not prepare the recovery phrase." /></div>
            <Button variant="secondary" onClick={() => void flow.show()}>Try again</Button>
          </>
        )}
        <Checkbox required label="I've saved these words somewhere safe" checked={flow.saved} onChange={(event) => flow.setSaved(event.target.checked)} {...flow.savedField} />
      </div>
    </SensitiveContent>
  )
}

export function NewWalletQuiz({ flow }: { flow: NewWalletFlow }) {
  return (
    <>
      {flow.positions.map((position, slot) => (
        <TextField {...secretInputProps} key={position} mono required label={`Word #${String(position + 1)}`} placeholder="Type the word"
          value={flow.answers[slot] ?? ''} onChange={(event) => flow.setAnswer(slot, event.target.value)} {...flow.answerField(slot)} />
      ))}
    </>
  )
}
