import { masterKeyFromSeed, mnemonicToSeed } from '@qbtc/crypto'
import { describe, expect, it } from 'vitest'
import { deriveClassicalAddress } from '../../src/main/wallet/addresses'
import { refusedAs, requireAddress } from '../../src/main/wallet/inputErrors'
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
