import { describe, expect, it, vi } from 'vitest'
import { unwrapBridge } from '../../src/renderer/lib/bridge'
import { passwordError } from '../../src/renderer/lib/passwordError'
import { fail, ok } from '../../src/shared/protocol'
import { FieldInputError, inputField } from '../../src/shared/fieldError'

describe('renderer bridge decoding', () => {
  it('carries the refused field of an input error and of nothing else', async () => {
    const api = unwrapBridge<{ refused(): Promise<void>; forged(): Promise<void>; plain(): Promise<void> }>({
      refused: async () => structuredClone(fail(new FieldInputError('recipient', 'That is not a valid address.'))),
      forged: async () => structuredClone(fail(Object.assign(new Error('x'), { name: 'FieldInputError', field: 'password' }))),
      plain: async () => structuredClone(fail(Object.assign(new Error('x'), { field: 'recipient' }))),
    })
    const refused = await api.refused().catch((error: unknown) => error)
    expect(refused).toMatchObject({ name: 'FieldInputError', message: 'That is not a valid address.', field: 'recipient' })
    expect(inputField(refused)).toBe('recipient')
    expect(inputField(await api.forged().catch((error: unknown) => error))).toBeUndefined()
    expect(inputField(await api.plain().catch((error: unknown) => error))).toBeUndefined()
  })

  it('preserves structured password metadata and synchronous unsubscribe functions', async () => {
    const error = Object.assign(new Error('Too many attempts.'), { name: 'UnlockThrottledError', retryAfterMs: 2100 })
    const unsubscribe = vi.fn()
    const api = unwrapBridge<{ check(): Promise<void>; value(): Promise<string>; onEvent(): () => void }>({
      check: async () => structuredClone(fail(error)),
      value: async () => structuredClone(ok('public-value')),
      onEvent: () => unsubscribe,
    })
    const received = await api.check().catch((error: unknown) => error)
    expect(received).toMatchObject({ name: 'UnlockThrottledError', retryAfterMs: 2100 })
    expect(passwordError(received)).toContain('3 seconds')
    expect(await api.value()).toBe('public-value')
    expect(api.onEvent()).toBe(unsubscribe)
  })
})
