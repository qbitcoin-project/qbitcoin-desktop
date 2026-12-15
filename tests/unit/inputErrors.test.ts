import { masterKeyFromSeed, mnemonicToSeed } from '@qbtc/crypto'
import { describe, expect, it } from 'vitest'
import { deriveClassicalAddress } from '../../src/main/wallet/addresses'
import { refusedAs, refusedLater, refusedWith, requireAddress } from '../../src/main/wallet/inputErrors'
import { fail } from '../../src/shared/protocol'

const MASTER = masterKeyFromSeed(mnemonicToSeed('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'))
const MAINNET = deriveClassicalAddress(MASTER, { chain: 0, index: 0, network: 'mainnet' })
const TESTNET = deriveClassicalAddress(MASTER, { chain: 0, index: 0, network: 'testnet' })

const refusal = (run: () => unknown): unknown => {
  try { run() } catch (error) { return fail(error) }
  return null
}

describe('requireAddress', () => {
  it('accepts an address of the network', () => {
    expect(refusal(() => requireAddress(MAINNET, 'mainnet', 'recipient'))).toBeNull()
    expect(refusal(() => requireAddress(TESTNET, 'testnet', 'recipient'))).toBeNull()
  })

  it('names the field and says when the address is of the other network', () => {
    expect(refusal(() => requireAddress(TESTNET, 'mainnet', 'recipient'))).toEqual({
      ok: false, error: { name: 'FieldInputError', message: 'That address belongs to another network.', field: 'recipient' },
    })
  })

  it.each(['', 'nonsense', MAINNET.slice(0, -1), ` ${MAINNET}`])('refuses %j without repeating it', (value) => {
    expect(refusal(() => requireAddress(value, 'mainnet', 'address'))).toEqual({
      ok: false, error: { name: 'FieldInputError', message: 'That is not a valid address.', field: 'address' },
    })
  })
})

describe('refusedAs', () => {
  it('returns what the decoder returns and replaces what it throws', () => {
    expect(refusedAs('address', 'Bad.', () => 7)).toBe(7)
    expect(refusal(() => refusedAs('address', 'Bad.', () => { throw new Error('internal detail') }))).toEqual({
      ok: false, error: { name: 'FieldInputError', message: 'Bad.', field: 'address' },
    })
  })
})

describe('refusedWith', () => {
  it('keeps the message of what the check throws', () => {
    expect(refusedWith('url', () => 'ok')).toBe('ok')
    expect(refusal(() => refusedWith('url', () => { throw new Error('Enter a node URL.') }))).toEqual({
      ok: false, error: { name: 'FieldInputError', message: 'Enter a node URL.', field: 'url' },
    })
  })

  it('leaves a refusal of another field as it is', () => {
    expect(refusal(() => refusedWith('url', () => requireAddress('nonsense', 'mainnet', 'recipient')))).toMatchObject({ error: { field: 'recipient' } })
  })
})

describe('refusedLater', () => {
  class Short extends Error {}

  it('names the field for the errors it is told are about the value', async () => {
    const about = (error: unknown): boolean => error instanceof Short
    await expect(refusedLater('amount', () => Promise.resolve(3n), about)).resolves.toBe(3n)
    await expect(refusedLater('amount', () => Promise.reject(new Short('Too much.')), about)).rejects.toMatchObject({ name: 'FieldInputError', field: 'amount', message: 'Too much.' })
    const offline = new Error('offline')
    await expect(refusedLater('amount', () => Promise.reject(offline), about)).rejects.toBe(offline)
  })

  it('takes every error as a refusal when nothing narrows it', async () => {
    await expect(refusedLater('key', () => Promise.reject(new Error('Bad key.')))).rejects.toMatchObject({ field: 'key', message: 'Bad key.' })
  })
})
