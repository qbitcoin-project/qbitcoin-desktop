import { masterKeyFromSeed, mnemonicToSeed } from '@qbtc/crypto'
import { activeScheme } from '../../src/main/crypto'
import { describe, expect, it, vi } from 'vitest'
import { AddressService, type WalletVault } from '../../src/main/wallet/AddressService'
import { WalletMetaStore } from '../../src/main/wallet/meta'
import { CLASSICAL_PREFIX } from './brand/fixtures'
import type * as brandDelegation from '../../src/main/brand/delegation'

// Delegated keys run on test prefixes, so this test passes in every brand.
vi.mock('../../src/main/brand/delegation', async (original) => {
  const { TEST_DELEGATION } = await import('../fixtures/delegationPrefixes')
  return { ...await original<typeof brandDelegation>(), DELEGATION: TEST_DELEGATION }
})

const MASTER = masterKeyFromSeed(mnemonicToSeed('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'))

// In-memory blob store + identity sealer. The real sealing is the Vault's job
// (covered by the crypto package); here we exercise index bookkeeping + the
// derivation wiring.
function fakes() {
  let blob: string | null = null
  const store = {
    read: async () => blob,
    write: async (b: string) => {
      blob = b
    },
  }
  const sealer = { sealData: async (p: string) => p, openData: async (b: string) => b }
  const vault: WalletVault = { getMasterKey: () => Promise.resolve(MASTER), on: () => () => {} }
  const service = new AddressService(vault, new WalletMetaStore(store, sealer), 'mainnet')
  return { service, readBlob: () => blob }
}

describe('AddressService', () => {
  it('returns a stable receive address at index 0 by default', async () => {
    const { service } = fakes()
    const a = await service.getReceiveAddress()
    const b = await service.getReceiveAddress()
    expect(a).toBe(b)
    expect(a.startsWith(CLASSICAL_PREFIX.mainnet)).toBe(true)
  })

  it('advances and persists the index on a new address', async () => {
    const { service, readBlob } = fakes()
    const first = await service.getReceiveAddress()
    const second = await service.getNewReceiveAddress()
    expect(second).not.toBe(first)
    // Indices are persisted per scheme (v2 meta); fresh addresses advance the ACTIVE one.
    expect(JSON.parse(readBlob()!)).toEqual({
      version: 2,
      schemes: { [activeScheme().id]: { receiveIndex: 1, changeIndex: 0, pqReceiveIndex: 0, pqChangeIndex: 0 } },
    })
    // The current receive address is now the advanced one.
    expect(await service.getReceiveAddress()).toBe(second)
  })

  it('lists every surfaced receive address with the current one flagged', async () => {
    const { service } = fakes()
    const first = await service.getReceiveAddress()
    const second = await service.getNewReceiveAddress()
    expect(await service.listReceiveAddresses()).toEqual([
      { address: first, index: 0, current: false },
      { address: second, index: 1, current: true },
    ])
  })

  it('refuses schnorr — HD wallets have no Schnorr branch', async () => {
    const { service } = fakes()
    await expect(service.getReceiveAddress('schnorr')).rejects.toThrow(/no Schnorr branch/)
    await expect(service.getNewReceiveAddress('schnorr')).rejects.toThrow(/no Schnorr branch/)
    await expect(service.listReceiveAddresses('schnorr')).rejects.toThrow(/no Schnorr branch/)
  })
})

// Change allocations must remain discoverable from only the seed, even after
// rejected sends and durable reservations from uncertain broadcasts.
it.each(['ecdsa', 'falcon512'] as const)('fills %s holes and refuses to issue beyond the recoverable pending gap', async (algo) => {
  const { deriveClassicalAddress, deriveFalconAddress } = await import('../../src/main/wallet/addresses')
  const { discoverChain, GAP_LIMIT_CHANGE } = await import('../../src/main/wallet/discovery')
  const { ZERO_STATS } = await import('../fixtures/staking')
  let blob: string | null = null
  const meta = new WalletMetaStore({ read: async () => blob, write: async (s) => { blob = s } }, { openData: async (s) => s, sealData: async (s) => s })
  const reserved = new Set<string>(), used = new Set<string>(), mempool = new Set<string>()
  const vault: WalletVault = { getMasterKey: async () => MASTER, on: () => () => {} }
  const lookup = { getAddressInfo: async (address: string) => ({ address, chain: { ...ZERO_STATS, fundedTxCount: used.has(address) ? 1 : 0 }, mempool: { ...ZERO_STATS, fundedTxCount: mempool.has(address) ? 1 : 0 }, tokens: {} }) }
  const create = () => new AddressService(vault, meta, 'testnet', 0, { lookup, reserved: async () => reserved, check: () => {} })
  const service = create()
  const address = () => algo === 'ecdsa' ? service.getChangeAddress() : service.getPqChangeAddress()
  const first = await address()
  for (let rejected = 0; rejected < 8; rejected++) {
    await service.recordChangeAddress(algo, await address())
    expect(await address()).toBe(first)
  }
  for (let pending = 0; pending < GAP_LIMIT_CHANGE; pending++) {
    const next = await address()
    expect(reserved.has(next)).toBe(false)
    reserved.add(next)
    mempool.add(next)
    await service.recordChangeAddress(algo, next)
  }
  const restored = create()
  await expect(algo === 'ecdsa' ? restored.getChangeAddress() : restored.getPqChangeAddress()).rejects.toThrow(/recoverable/)
  // Even accepted mempool changes cannot extend the gap until they confirm.
  mempool.clear()
  await expect(address()).rejects.toThrow(/recoverable/)
  reserved.delete(first)
  expect(await address()).toBe(first)
  used.add(first)
  const derive = (chain: 0 | 1, index: number) => (algo === 'ecdsa' ? deriveClassicalAddress : deriveFalconAddress)(MASTER, { account: 0, chain, index, network: 'testnet' })
  const lastPending = [...reserved].at(-1)!
  used.add(lastPending)
  const fromSeed = await discoverChain(derive, lookup, 1, 0, GAP_LIMIT_CHANGE)
  expect(fromSeed.some((a) => a.address === lastPending)).toBe(true)
  const next = await address()
  expect(reserved.has(next)).toBe(false)
  expect(fromSeed.some((a) => a.address === next)).toBe(true)
})

describe('change allocation lookups', () => {
  const GAP = 6
  type Algo = 'ecdsa' | 'falcon512'

  const derived = new Map<string, string>()

  async function setup(algo: Algo, floor = 0) {
    const { deriveClassicalAddress, deriveFalconAddress } = await import('../../src/main/wallet/addresses')
    const { ZERO_STATS } = await import('../fixtures/staking')
    const at = async (index: number) => {
      const key = `${algo}:${index}`
      if (!derived.has(key)) derived.set(key, await (algo === 'ecdsa' ? deriveClassicalAddress : deriveFalconAddress)(MASTER, { account: 0, chain: 1, index, network: 'testnet' }))
      return derived.get(key)!
    }
    let blob: string | null = JSON.stringify({ version: 2, schemes: { [activeScheme().id]: { receiveIndex: 0, changeIndex: floor, pqReceiveIndex: 0, pqChangeIndex: floor } } })
    const meta = new WalletMetaStore({ read: async () => blob, write: async (s) => { blob = s } }, { openData: async (s) => s, sealData: async (s) => s })
    const state = { used: new Set<string>(), mempool: new Set<string>(), reserved: new Set<string>(), asked: [] as string[], keys: 0, check: () => {} }
    const listeners: ((event: { type: string }) => void)[] = []
    const vault: WalletVault = { getMasterKey: async () => { state.keys++; return MASTER }, on: (l) => { listeners.push(l); return () => {} } }
    const info = (address: string) => ({ address, chain: { ...ZERO_STATS, fundedTxCount: state.used.has(address) ? 1 : 0 }, mempool: { ...ZERO_STATS, fundedTxCount: state.mempool.has(address) ? 1 : 0 }, tokens: {} })
    const lookup = { getAddressInfo: async (address: string) => { state.asked.push(address); return info(address) } }
    const service = new AddressService(vault, meta, 'testnet', 0, { lookup, reserved: async () => state.reserved, check: () => state.check() })
    const next = () => algo === 'ecdsa' ? service.getChangeAddress() : service.getPqChangeAddress()
    // The rule the allocation must keep: one address at a time from index 0.
    const expected = async (): Promise<string | null> => {
      let inactive = 0
      for (let index = 0; index < 1000; index++) {
        const address = await at(index)
        if (state.used.has(address)) { inactive = 0; continue }
        if (!state.mempool.has(address) && !state.reserved.has(address)) return address
        if (++inactive >= GAP) return null
      }
      return null
    }
    return { service, state, at, next, expected, lock: () => listeners.forEach((l) => l({ type: 'locked' })) }
  }

  it('chooses the address a one-by-one scan would choose, whatever the stored index', async () => {
    let seed = 7
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let round = 0; round < 40; round++) {
      const w = await setup('ecdsa', Math.floor(random() * 30))
      const usedUpTo = Math.floor(random() * 25)
      for (let index = 0; index < 40; index++) {
        const address = await w.at(index)
        const roll = random()
        if (index < usedUpTo ? roll < 0.85 : roll < 0.1) w.state.used.add(address)
        else if (roll > 0.8) w.state.mempool.add(address)
        else if (roll > 0.65) w.state.reserved.add(address)
      }
      for (let call = 0; call < 2; call++) {
        const want = await w.expected()
        if (want === null) await expect(w.next()).rejects.toThrow(/recoverable/)
        else expect(await w.next()).toBe(want)
        if (want !== null) w.state.used.add(want)
      }
    }
  }, 20_000)

  it.each(['ecdsa', 'falcon512'] as const)('asks about confirmed %s addresses and derives them once per unlock', async (algo) => {
    const used = 20
    const w = await setup(algo, used)
    for (let index = 0; index < used; index++) w.state.used.add(await w.at(index))
    const first = await w.next()
    expect(first).toBe(await w.at(used))
    expect(w.state.asked).toHaveLength(used + GAP)
    const keys = w.state.keys

    w.state.asked.length = 0
    expect(await w.next()).toBe(first)
    expect(w.state.asked).toHaveLength(GAP)
    expect(w.state.asked.some((address) => w.state.used.has(address))).toBe(false)
    await w.service.recordChangeAddress(algo, first)
    expect(w.state.keys).toBe(keys)

    w.lock()
    w.state.asked.length = 0
    expect(await w.next()).toBe(first)
    expect(w.state.asked).toHaveLength(used + 1 + GAP)
    expect(w.state.keys).toBeGreaterThan(keys)
  })

  it('still fills a hole below the addresses it has already seen confirmed', async () => {
    const w = await setup('ecdsa', 4)
    for (const index of [0, 1, 3]) w.state.used.add(await w.at(index))
    expect(await w.next()).toBe(await w.at(2))
    w.state.reserved.add(await w.at(2))
    expect(await w.next()).toBe(await w.at(4))
    w.state.reserved.clear()
    expect(await w.next()).toBe(await w.at(2))
  })

  it('counts a pending run that crosses two lookup windows as one gap', async () => {
    const w = await setup('ecdsa')
    w.state.used.add(await w.at(2))
    for (const index of [0, 1, 3, 4, 5, 6, 7, 8]) w.state.mempool.add(await w.at(index))
    await expect(w.next()).rejects.toThrow(/recoverable/)
    expect(w.state.asked).toHaveLength(9)
    w.state.mempool.delete(await w.at(8))
    expect(await w.next()).toBe(await w.at(8))
  })

  it('stops when the spending gate closes during the lookups', async () => {
    const w = await setup('ecdsa')
    let calls = 0
    w.state.check = () => { if (++calls > 1) throw new Error('Wallet is locked.') }
    await expect(w.next()).rejects.toThrow('Wallet is locked.')
  })
})
