import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFieldTracker, type FieldErrors } from '../../src/renderer/lib/useFieldErrors'

type Name = 'name' | 'address'
const EMPTY: FieldErrors<Name> = { name: 'Enter a name.', address: 'Enter an address.' }
const VALID: FieldErrors<Name> = { name: null, address: null }

function setup(errors: FieldErrors<Name> = EMPTY) {
  const state = { shown: [] as Name[], focused: [] as Name[] }
  const tracker = createFieldTracker<Name>(errors, (shown) => { state.shown = [...shown] }, (name) => { state.focused.push(name) })
  return { tracker, state }
}

describe('field error visibility', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('keeps a field that was not edited neutral when it is left', () => {
    const { tracker, state } = setup()
    tracker.leave('name')
    expect(state.shown).toEqual([])
  })

  it('shows an edited field when it is left and hides it while it is edited again', () => {
    const { tracker, state } = setup()
    tracker.edit('name')
    expect(state.shown).toEqual([])
    tracker.leave('name')
    expect(state.shown).toEqual(['name'])
    tracker.edit('name')
    expect(state.shown).toEqual([])
    tracker.leave('name')
    expect(state.shown).toEqual(['name'])
  })

  it('shows every invalid field on a failed submit and asks for focus in the first one', () => {
    const { tracker, state } = setup()
    expect(tracker.submit()).toBe(false)
    expect(state.shown).toEqual(['name', 'address'])
    expect(state.focused).toEqual(['name'])
    tracker.sync({ name: null, address: 'Enter an address.' })
    tracker.edit('name')
    expect(state.shown).toEqual(['address'])
    expect(tracker.submit()).toBe(false)
    expect(state.shown).toEqual(['address'])
    expect(state.focused).toEqual(['name', 'address'])
  })

  it('passes a valid form and then treats its fields as untouched', () => {
    const { tracker, state } = setup(VALID)
    tracker.edit('name')
    expect(tracker.submit()).toBe(true)
    expect(state.focused).toEqual([])
    // The form cleared the field itself after the attempt; leaving it blames nothing.
    tracker.sync(EMPTY)
    tracker.leave('name')
    expect(state.shown).toEqual([])
  })

  it('drops an error that waited for the pointer when the field was edited again first', () => {
    const { tracker, state } = setup()
    tracker.press()
    tracker.leave('name')
    tracker.submit()
    tracker.release()
    tracker.edit('name')
    vi.runAllTimers()
    expect(state.shown).toEqual(['address'])
  })

  it('waits for the pointer to be released before it shows an error on leave', () => {
    const { tracker, state } = setup()
    tracker.edit('name')
    tracker.press()
    tracker.leave('name')
    expect(state.shown).toEqual([])
    tracker.release()
    expect(state.shown).toEqual([])
    vi.runAllTimers()
    expect(state.shown).toEqual(['name'])
  })

  it('does not bring an error back when the click that left the field reset the form', () => {
    const { tracker, state } = setup()
    tracker.edit('name')
    tracker.press()
    tracker.leave('name')
    tracker.release()
    tracker.reset()
    vi.runAllTimers()
    expect(state.shown).toEqual([])
  })

  it('forgets a field whose value the form filled in itself', () => {
    const { tracker, state } = setup()
    tracker.edit('address')
    tracker.leave('address')
    expect(state.shown).toEqual(['address'])
    tracker.clear('address')
    expect(state.shown).toEqual([])
    tracker.leave('address')
    expect(state.shown).toEqual([])
  })
})

describe('a value refused by the main process', () => {
  function refusals() {
    const state = { shown: [] as Name[], refused: {} as Partial<Record<Name, string>>, focused: [] as Name[] }
    const tracker = createFieldTracker<Name>(VALID, (shown, refused) => { state.shown = [...shown]; state.refused = Object.fromEntries(refused) }, (name) => { state.focused.push(name) })
    return { tracker, state }
  }
  type Tracker = ReturnType<typeof refusals>['tracker']

  it('is shown for its field, takes focus there and leaves the other fields alone', () => {
    const { tracker, state } = refusals()
    tracker.refuse('address', 'That is not a valid address.')
    expect(state.refused).toEqual({ address: 'That is not a valid address.' })
    expect(state.shown).toEqual([])
    expect(state.focused).toEqual(['address'])
  })

  it('goes away when that field is edited, cleared, submitted again or the form is reset', () => {
    for (const act of [(t: Tracker) => t.edit('address'), (t: Tracker) => t.clear('address'), (t: Tracker) => { t.submit() }, (t: Tracker) => t.reset()]) {
      const { tracker, state } = refusals()
      tracker.refuse('address', 'That is not a valid address.')
      act(tracker)
      expect(state.refused).toEqual({})
    }
  })

  it('stays while another field is edited', () => {
    const { tracker, state } = refusals()
    tracker.refuse('address', 'That is not a valid address.')
    tracker.edit('name')
    expect(state.refused).toEqual({ address: 'That is not a valid address.' })
  })
})
