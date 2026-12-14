import { describe, expect, it } from 'vitest'
import { VaultOrchestrator, type AddressOps, type ChainOps, type CoinOps, type ContactOps, type MnemonicTools, type NodeOps, type SendOps, type SweepOps, type DowngradeOps,
  type UpgradeOps, type VaultLike, type WalletOps, type StakingOps } from '../../src/main/vault/orchestrator'
import type { NodeSettings, VaultStatus } from '../../src/shared/protocol'

const SEED = 'SEED-MUST-NEVER-CROSS-THE-BRIDGE'
const MNEMONIC = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

// Stand-in for the real Vault. `seed` is the secret that must never appear in a
// bridge response. (Autolock is the Vault's own concern and is tested there.)
class FakeVault implements VaultLike {
  status: VaultStatus = 'empty'
  readonly seed = SEED
  getStatus(): VaultStatus {
    return this.status
  }
  create(_mnemonic: string, _password: string): void {
    this.status = 'unlocked'
  }
  unlock(password: string): void {
    if (password !== 'pw') throw new Error('bad password')
    this.status = 'unlocked'
  }
  lock(): void {
    this.status = 'locked'
  }
  destroy(): void {
    this.status = 'empty'
  }
  revealMnemonic(password: string): string {
    if (password !== 'pw') throw new Error('bad password')
    return MNEMONIC
  }
  changePassword(oldPassword: string, _newPassword: string): void {
    if (oldPassword !== 'pw') throw new Error('bad password')
  }
  activityPings = 0
  noteActivity(): void {
    this.activityPings++
  }
}

const TOOLS: MnemonicTools = {
  generateMnemonic: () => MNEMONIC,
  validateMnemonic: (phrase) => phrase.trim() === MNEMONIC,
}

const ADDRESSES: AddressOps = {
  getReceiveAddress: async () => 'bq_receive',
  getNewReceiveAddress: async () => 'bq_new',
  listReceiveAddresses: async () => [{ address: 'bq_receive', index: 0, current: true }],
}

const CHAIN: ChainOps = {
  getSummary: async () => ({ balanceAtomic: '0', tipHeight: 0, addressCount: 0 }),
  getHistory: async () => ({ items: [], hasMore: false }),
  estimateFee: async () => ({ fast: 1, medium: 1, slow: 1 }),
  listTokens: async () => [],
  setTxLabel: async () => {},
  getTxDetail: async (txid) => ({ txid, confirmations: 0, sizeBytes: 0, totalInAtomic: '0', totalOutAtomic: '0', feeAtomic: '0', inputs: [], outputs: [] }),
  getTxRaw: async (txid) => `raw:${txid}`,
  getSnapshot: async () => null,
}

const SEND: SendOps = {
  buildSend: async (recipient, amountAtomic) => ({
    recipient,
    amountAtomic: amountAtomic.toString(),
    feeAtomic: '200',
    changeAtomic: '0',
    totalAtomic: (amountAtomic + 200n).toString(),
    signature: 'ECDSA',
  }),
  maxSendable: async () => ({ amountAtomic: '900', feeAtomic: '100' }),
  buildTokenSend: async (tokenId, recipient, amount) => ({ recipient, tokenId, tokenAmountAtomic: amount.toString(), feeAtomic: '5', signature: 'ECDSA' }),
  confirmSend: async () => ({ txid: 'deadbeef' }),
}

const COIN_ROW = { outpoint: 'aa:0', address: 'bqx', valueAtomic: '100', confirmations: 3, algo: 'ecdsa' as const, frozen: false }
const COINS: CoinOps = {
  list: async () => [COIN_ROW],
  setLabel: async () => {},
  setFrozen: async () => {},
}

const CONTACTS: ContactOps = {
  list: async () => [{ name: 'Amy', address: 'bqamy' }],
  add: async () => {},
  remove: async () => {},
}

const WALLETS: WalletOps = {
  list: async () => [],
  add: async () => [],
  addSeed: async () => [],
  inspectKey: async () => ({ candidates: [], addresses: {} }),
  addKey: async () => [],
  restore: async () => 'unlocked',
  switch: async () => [],
  rename: async () => [],
  remove: async () => [],
  revealBackup: async (walletId, password, check) => {
    check()
    if (password !== 'pw') throw new Error('bad password')
    return { walletId, kind: 'seed', mnemonic: MNEMONIC }
  },
  exportPublicData: async (walletId) => ({ walletId, kind: 'descriptor', text: 'watch-descriptor', network: 'mainnet' }),
}

const SWEEP: SweepOps = {
  scan: async () => ({ address: 'bqkey', balanceAtomic: '5000' }),
  build: async () => ({ recipient: 'bqkey', amountAtomic: '4000', feeAtomic: '1000', changeAtomic: '0', totalAtomic: '5000', signature: 'ECDSA' }),
  confirm: async () => ({ txid: 'ab'.repeat(32) }),
  cancel: () => {},
}

const PUBLIC_NODES = [{ url: 'https://api.example.org', name: 'example.org', operator: 'Example Project' }]
const nodeSettings = (patch: Partial<NodeSettings> = {}): NodeSettings => ({
  selected: 'public',
  publicNodes: PUBLIC_NODES,
  selectedPublicUrl: PUBLIC_NODES[0].url,
  network: 'mainnet',
  customNodes: [],
  tor: false,
  hasAuth: false,
  ...patch,
})

const NODE: NodeOps = {
  get: () => nodeSettings(),
  select: async (kind) => nodeSettings({ selected: kind }),
  setOwn: async (url, user) => nodeSettings({ selected: 'own', ownUrl: url, hasAuth: user !== undefined }),
  clearOwn: async () => nodeSettings(),
  setTor: (enabled) => nodeSettings({ tor: enabled }),
  status: async () => ({ url: 'https://api.example.org', reachable: true, chain: 'main', blockHeight: 1, syncing: false, latencyMs: 5 }),
  setNetwork: async () => {},
  addCustom: async (url, name) => nodeSettings({ customNodes: [name !== undefined ? { url, name } : { url }] }),
  removeCustom: async () => nodeSettings(),
}

const DOWNGRADE_OPS: DowngradeOps = {
  info: async () => ({ enabled: false }),
  status: async () => {
    throw new Error('The BTC downgrade is not available for this wallet.')
  },
  plan: async () => {
    throw new Error('The BTC downgrade is not available for this wallet.')
  },
  convert: async () => {
    throw new Error('The BTC downgrade is not available for this wallet.')
  },
  reclaim: async () => {
    throw new Error('The BTC downgrade is not available for this wallet.')
  },
}

const UPGRADE_OPS: UpgradeOps = {
  info: async () => ({ enabled: false }),
  address: async () => {
    throw new Error('BTC upgrade is not available for this wallet.')
  },
  status: async () => {
    throw new Error('BTC upgrade is not available for this wallet.')
  },
  plan: async () => {
    throw new Error('BTC upgrade is not available for this wallet.')
  },
  convert: async () => {
    throw new Error('BTC upgrade is not available for this wallet.')
  },
  returnBtc: async () => {
    throw new Error('BTC upgrade is not available for this wallet.')
  },
}

function make(staking?: StakingOps) {
  const vault = new FakeVault()
  return {
    vault,
    orch: new VaultOrchestrator({ vault, mnemonic: TOOLS, addresses: ADDRESSES, chain: CHAIN, send: SEND, coins: COINS, contacts: CONTACTS, wallets: WALLETS, sweep: SWEEP, node: NODE, upgrade: UPGRADE_OPS, downgrade: DOWNGRADE_OPS, staking }),
  }
}

describe('VaultOrchestrator', () => {
  it('gates every staking route on unlock and validates public request fields before calling the service', async () => {
    const called: string[] = []
    const never = async (): Promise<never> => { throw new Error('Unexpected request') }
    const staking: StakingOps = { info: async () => { called.push('info'); return { enabled: false, fixedAddresses: false, fundingEnabled: false, minimumVerified: false, network: 'testnet', algorithms: [] } },
      list: async () => { called.push('list'); return { addresses: [], operations: [] } }, refresh: never, buildFunding: never, buildWithdrawal: never,
      confirm: async (id) => { called.push(id); return { operationId: id, state: 'pending' } }, retry: never, buildRecovery: never, setAutoRetry: never }
    const { orch, vault } = make(staking)
    for (const type of ['staking.info', 'staking.list', 'staking.refresh', 'staking.buildFunding', 'staking.buildWithdrawal', 'staking.confirm', 'staking.retry', 'staking.buildRecovery', 'staking.setAutoRetry'] as const) {
      const result = await orch.handle({ type } as Parameters<typeof orch.handle>[0])
      expect(result).toMatchObject({ ok: false, error: { message: 'Unlock the wallet to use staking.' } })
    }
    expect(called).toEqual([])
    vault.status = 'unlocked'
    expect((await orch.handle({ type: 'staking.info' })).ok).toBe(true)
    expect((await orch.handle({ type: 'staking.list' })).ok).toBe(true)
    expect((await orch.handle({ type: 'staking.confirm', draftId: 'exact-reviewed-id' })).ok).toBe(true)
    expect(called).toEqual(['info', 'list', 'exact-reviewed-id'])
    const invalid = await orch.handle({ type: 'staking.buildFunding', request: { algo: 'schnorr', amountAtomic: '1' } } as unknown as Parameters<typeof orch.handle>[0])
    expect(invalid).toMatchObject({ ok: false, error: { message: 'Invalid staking request.' } })
    for (const request of [null, {}, { address: 'a', amountAtomic: 1 }, { address: 'a', amountAtomic: '1', max: 'yes' }, { address: 'a', amountAtomic: '0', tokenId: 'invalid' }]) {
      expect(await orch.handle({ type: 'staking.buildWithdrawal', request } as unknown as Parameters<typeof orch.handle>[0])).toMatchObject({ ok: false, error: { message: 'Invalid unstake request.' } })
    }
    expect(await orch.handle({ type: 'staking.setAutoRetry', operationId: 'id', enabled: 'yes' } as unknown as Parameters<typeof orch.handle>[0])).toMatchObject({ ok: false, error: { message: 'Invalid retry setting.' } })
    const withdrawal = { address: 'exact-staking-address', amountAtomic: '1000', max: false }
    staking.buildWithdrawal = async (request) => { expect(request).toEqual(withdrawal); throw new Error('Valid unstake reached service') }
    expect(await orch.handle({ type: 'staking.buildWithdrawal', request: withdrawal })).toMatchObject({ ok: false, error: { message: 'Valid unstake reached service' } })
  })

  it('reports the vault status', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'vault.getStatus' })).toEqual({ ok: true, value: 'empty' })
  })

  it('create unlocks', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'vault.create', mnemonic: MNEMONIC, password: 'pw' })).toEqual({ ok: true, value: 'unlocked' })
  })

  it('lock then unlock round-trips the status', async () => {
    const { orch } = make()
    await orch.handle({ type: 'vault.create', mnemonic: MNEMONIC, password: 'pw' })
    expect(await orch.handle({ type: 'vault.lock' })).toEqual({ ok: true, value: 'locked' })
    expect(await orch.handle({ type: 'vault.unlock', password: 'pw' })).toEqual({ ok: true, value: 'unlocked' })
  })

  it('fails a wrong unlock password with a serialized error, no internals', async () => {
    const { orch } = make()
    const r = await orch.handle({ type: 'vault.unlock', password: 'nope' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toEqual({ name: 'Error', message: 'bad password' })
  })

  it('generates and validates mnemonics via the injected tools', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'vault.generateMnemonic', sessionId: 'test-session' })).toEqual({ ok: true, value: MNEMONIC })
    expect(await orch.handle({ type: 'vault.validateMnemonic', phrase: MNEMONIC })).toEqual({ ok: true, value: true })
    expect(await orch.handle({ type: 'vault.validateMnemonic', phrase: 'nope' })).toEqual({ ok: true, value: false })
  })

  it('routes receive-address requests to the address service', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'wallet.getReceiveAddress' })).toEqual({ ok: true, value: 'bq_receive' })
    expect(await orch.handle({ type: 'wallet.getNewReceiveAddress' })).toEqual({ ok: true, value: 'bq_new' })
    expect(await orch.handle({ type: 'wallet.listReceiveAddresses' })).toEqual({
      ok: true,
      value: [{ address: 'bq_receive', index: 0, current: true }],
    })
  })

  it('routes chain reads to the chain service', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'chain.getSummary' })).toEqual({ ok: true, value: { balanceAtomic: '0', tipHeight: 0, addressCount: 0 } })
    expect(await orch.handle({ type: 'chain.estimateFee' })).toEqual({ ok: true, value: { fast: 1, medium: 1, slow: 1 } })
  })

  it('routes a transaction-label write to the chain ops', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'chain.setTxLabel', txid: 'tx1', label: 'Rent' })).toEqual({ ok: true, value: undefined })
  })

  it('routes send requests to the send service (amount parsed to bigint)', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'wallet.buildSend', recipient: 'bqabc', amountAtomic: '1000' })).toEqual({
      ok: true,
      value: { recipient: 'bqabc', amountAtomic: '1000', feeAtomic: '200', changeAtomic: '0', totalAtomic: '1200', signature: 'ECDSA' },
    })
    expect(await orch.handle({ type: 'wallet.confirmSend' })).toEqual({ ok: true, value: { txid: 'deadbeef' } })
  })

  it('routes coin-control requests to the coin service', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'coins.list' })).toEqual({ ok: true, value: [COIN_ROW] })
    expect(await orch.handle({ type: 'coins.setFrozen', outpoint: 'aa:0', frozen: true })).toEqual({ ok: true, value: undefined })
  })

  it('routes contact requests to the contact service (returns the list)', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'contacts.list' })).toEqual({ ok: true, value: [{ name: 'Amy', address: 'bqamy' }] })
    expect(await orch.handle({ type: 'contacts.add', name: 'Amy', address: 'bqamy' })).toEqual({ ok: true, value: [{ name: 'Amy', address: 'bqamy' }] })
  })

  it('routes wallet-management requests to the wallet ops', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'wallets.list' })).toEqual({ ok: true, value: [] })
    expect(await orch.handle({ type: 'wallets.switch', id: 'default' })).toEqual({ ok: true, value: [] })
  })

  it('changes the password only with the right current password', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'vault.changePassword', oldPassword: 'pw', newPassword: 'newpass12' })).toEqual({ ok: true, value: undefined })
    expect((await orch.handle({ type: 'vault.changePassword', oldPassword: 'x', newPassword: 'newpass12' })).ok).toBe(false)
  })

  it('routes a noteActivity ping to the vault', async () => {
    const { orch, vault } = make()
    expect(await orch.handle({ type: 'vault.noteActivity' })).toEqual({ ok: true, value: undefined })
    expect(vault.activityPings).toBe(1)
  })

  it('routes upgrade requests; the capability probe works while others surface the error', async () => {
    const { orch } = make()
    expect(await orch.handle({ type: 'upgrade.info' })).toEqual({ ok: true, value: { enabled: false } })
    for (const type of ['upgrade.status', 'upgrade.address'] as const) {
      const res = await orch.handle({ type })
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error.message).toMatch(/not available/)
    }
  })

  it('reveals the mnemonic only with the right password', async () => {
    const { orch } = make()
    await orch.handle({ type: 'vault.create', mnemonic: MNEMONIC, password: 'pw' })
    expect(await orch.handle({ type: 'wallets.revealBackup', walletId: 'default', sessionId: 'test-session', password: 'pw' }, () => {})).toEqual({ ok: true, value: { walletId: 'default', kind: 'seed', mnemonic: MNEMONIC } })
    expect((await orch.handle({ type: 'wallets.revealBackup', walletId: 'default', sessionId: 'test-session', password: 'x' }, () => {})).ok).toBe(false)
    expect((await orch.handle({ type: 'wallets.revealBackup', walletId: 'default', sessionId: 's', password: 'pw' })).ok).toBe(false)
  })

  it('never returns seed material across the bridge', async () => {
    const { orch, vault } = make()
    const responses = [
      await orch.handle({ type: 'vault.getStatus' }),
      await orch.handle({ type: 'vault.create', mnemonic: MNEMONIC, password: 'pw' }),
      await orch.handle({ type: 'vault.lock' }),
      await orch.handle({ type: 'vault.unlock', password: 'pw' }),
      await orch.handle({ type: 'vault.destroy' }),
    ]
    expect(JSON.stringify(responses)).not.toContain(vault.seed)
  })
})
