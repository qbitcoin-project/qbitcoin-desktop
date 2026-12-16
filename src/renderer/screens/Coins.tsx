import { ordinaryCoinAvailable } from '../../shared/coinAvailability'
import { useId, useRef, useState, type ReactNode } from 'react'
import type { UtxoView } from '../../shared/protocol'
import { isMature } from '../../shared/maturity'
import { formatNative, formatToken, tokenLabels } from '../lib/format'
import { wallet } from '../lib/wallet'
import { invalidate, mutateCoins, useAssetLabel, useCoins, useTokens } from '../lib/walletData'
import { Button, IconButton, LabelInput, PencilIcon, Pill, Screen, SearchIcon, SendIcon, SnowIcon } from '../ui'
import './Coins.css'

type Filter = 'all' | 'spendable' | 'frozen' | 'tokens'
const FILTERS: readonly (readonly [Filter, string])[] = [
  ['all', 'All'],
  ['spendable', 'Spendable'],
  ['frozen', 'Frozen'],
  ['tokens', 'Tokens'],
]

// Display label for a token UTXO's amount, resolved from the token list.
type TokenAsset = { ticker: string; decimals: number }

// Coin control: the wallet's UTXOs with per-coin label, freeze, and selection.
// The renderer reads the inventory from main and applies changes through it; it
// holds no keys. Selecting coins and pressing "Send selected" hands the chosen
// outpoints to the send flow, which spends exactly those.
export function Coins({ onSendSelected }: { onSendSelected: (outpoints: string[]) => void }) {
  const { data: coinsData, error: loadError } = useCoins()
  const { data: tokensData } = useTokens()
  const coins = coinsData ?? null
  const tokenById = new Map((tokensData ?? []).map((t) => [t.id, t] as const))
  const [selection, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const asset = useAssetLabel()
  const selected = new Set([...selection].filter((id) => coins?.some((coin) => coin.outpoint === id && ordinaryCoinAvailable(coin) && !coin.maturityUnknown && coin.tokenId === undefined)))

  // Optimistic edit of the shared coin list; on a failed write we reload the
  // truth from the node (invalidate), which also reverts the optimistic change.
  function patch(outpoint: string, change: Partial<UtxoView>): void {
    mutateCoins((prev) => prev.map((c) => (c.outpoint === outpoint ? { ...c, ...change } : c)))
  }

  function toggleSelect(outpoint: string): void {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(outpoint)) next.delete(outpoint)
      else next.add(outpoint)
      return next
    })
  }

  async function saveLabel(outpoint: string, label: string): Promise<void> {
    const trimmed = label.trim()
    patch(outpoint, { label: trimmed === '' ? undefined : trimmed })
    try {
      await wallet.setUtxoLabel(outpoint, trimmed)
    } catch (e) {
      setError((e as Error).message)
      invalidate('coins')
    }
  }

  async function setFrozen(coin: UtxoView, frozen: boolean): Promise<void> {
    if (coin.frozen === frozen) return
    patch(coin.outpoint, { frozen })
    // Freezing a coin protects it from spending, so it can no longer be selected.
    if (frozen) {
      setSelected((prev) => {
        if (!prev.has(coin.outpoint)) return prev
        const next = new Set(prev)
        next.delete(coin.outpoint)
        return next
      })
    }
    try {
      await wallet.setUtxoFrozen(coin.outpoint, frozen)
    } catch (e) {
      setError((e as Error).message)
      invalidate('coins')
    }
  }

  async function freezeSelected(): Promise<void> {
    for (const c of list.filter((x) => selected.has(x.outpoint) && !x.frozen)) {
      await setFrozen(c, true)
    }
  }

  const list = coins ?? []
  const shownError = error ?? loadError?.message ?? null
  // Native stats are native-only: a token UTXO has a zero native value and is shown as
  // its own row, never counted as spendable/frozen native value or as a native coin.
  const nativeCoins = list.filter((c) => c.tokenId === undefined)
  const frozenTotal = nativeCoins.filter((c) => c.frozen).reduce((sum, c) => sum + BigInt(c.valueAtomic), 0n)
  const spendableTotal = nativeCoins.filter((c) => ordinaryCoinAvailable(c) && isMature(c)).reduce((sum, c) => sum + BigInt(c.valueAtomic), 0n)
  const maturingTotal = nativeCoins.filter((c) => ordinaryCoinAvailable(c) && !c.maturityUnknown && !isMature(c)).reduce((sum, c) => sum + BigInt(c.valueAtomic), 0n)
  const selectedTotal = nativeCoins.filter((c) => selected.has(c.outpoint)).reduce((sum, c) => sum + BigInt(c.valueAtomic), 0n)

  const q = search.trim().toLowerCase()
  const filtered = list.filter((c) => {
    if (filter === 'spendable' && (!ordinaryCoinAvailable(c) || !isMature(c))) return false
    if (filter === 'frozen' && !c.frozen) return false
    if (filter === 'tokens' && c.tokenId === undefined) return false
    if (q !== '' && !(c.address.toLowerCase().includes(q) || (c.label ?? '').toLowerCase().includes(q))) return false
    return true
  })

  return (
    <Screen>
      <div className="coins">
        <section aria-label="Totals">
        <dl className="coin-stats">
          <StatCard label="Spendable" value={formatNative(spendableTotal.toString())} unit />
          {maturingTotal > 0n && <StatCard label="Maturing" value={formatNative(maturingTotal.toString())} unit />}
          <StatCard label="Frozen" value={formatNative(frozenTotal.toString())} unit tone="frozen" icon={<SnowIcon size={13} />} />
          <StatCard label="Coins" value={String(nativeCoins.length)} narrow />
        </dl>
        </section>

        <div className="coin-controls">
          <div className="coin-filters" role="group" aria-label="Filter coins">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" className="filter-chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          <div className="field-wrap coin-search">
            <SearchIcon size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search label or address" aria-label="Search coins" />
          </div>
        </div>

        {shownError !== null && <div role="alert" className="field-hint field-hint--error coins-error">{shownError}</div>}

        <div className="coin-card">
          {coins === null ? (
            <div className="coin-loading">Loading…</div>
          ) : filtered.length === 0 ? (
            <div className="coin-empty">
              <div className="coin-empty-title">No coins yet</div>
              <div>Nothing matches this filter. Receive {asset} to create your first UTXO.</div>
            </div>
          ) : (
            <ul className="coin-list" aria-label="Coins">
              {filtered.map((coin) => {
                const tb = coin.tokenId !== undefined ? tokenById.get(coin.tokenId) : undefined
                const tokenAsset: TokenAsset | undefined =
                  coin.tokenId !== undefined ? { ticker: tb !== undefined ? tokenLabels(tb).ticker : 'Token', decimals: tb?.decimals ?? 6 } : undefined
                return (
                  <CoinRow
                    key={coin.outpoint}
                    coin={coin}
                    tokenAsset={tokenAsset}
                    selected={selected.has(coin.outpoint)}
                    onToggleSelect={() => toggleSelect(coin.outpoint)}
                    onLabel={(l) => void saveLabel(coin.outpoint, l)}
                    onToggleFreeze={() => void setFrozen(coin, !coin.frozen)}
                  />
                )
              })}
            </ul>
          )}
        </div>

        {selected.size > 0 && (
          <div className="coin-selection">
            <div className="coin-selection-bar" role="group" aria-label="Selected coins">
              <div className="coin-selection-text">
                <strong>{selected.size} selected</strong> · <span className="coin-selection-total">{formatNative(selectedTotal.toString())} {asset}</span>
              </div>
              <div className="coin-selection-rule" />
              <Button size="sm" onClick={() => onSendSelected([...selected])}>
                <SendIcon size={16} />
                Send selected
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void freezeSelected()}>
                <SnowIcon size={16} />
                Freeze
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          </div>
        )}
      </div>
    </Screen>
  )
}

function StatCard({ label, value, unit = false, narrow = false, tone, icon }: { label: string; value: string; unit?: boolean; narrow?: boolean; tone?: 'frozen'; icon?: ReactNode }) {
  const asset = useAssetLabel()
  return (
    <div className={narrow ? 'coin-stat coin-stat--narrow' : 'coin-stat'} data-tone={tone}>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>
        {value}
        {unit && <span className="coin-stat-unit"> {asset}</span>}
      </dd>
    </div>
  )
}

// Why a coin cannot be picked for a send. A frozen coin already shows its pill,
// so that reason is only read out.
function blockers(coin: UtxoView, token: boolean): readonly string[] {
  const notes: string[] = []
  if (token) notes.push('Tokens are sent from the Tokens panel, not coin control')
  if (coin.delegated) notes.push('Staking · unstake before sending')
  if (coin.reservedBy !== undefined) notes.push('Reserved by a pending transaction')
  if (coin.availabilityUnknown) notes.push('Spending unavailable · restore staking data')
  return notes
}

function CoinRow({
  coin,
  tokenAsset,
  selected,
  onToggleSelect,
  onLabel,
  onToggleFreeze,
}: {
  coin: UtxoView
  tokenAsset?: TokenAsset
  selected: boolean
  onToggleSelect: () => void
  onLabel: (label: string) => void
  onToggleFreeze: () => void
}) {
  const [editing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const asset = useAssetLabel()
  const id = useId()
  const name = coin.label ?? coin.address
  const amount = tokenAsset !== undefined ? `${formatToken(coin.tokenAmountAtomic ?? '0', tokenAsset.decimals)} ${tokenAsset.ticker}` : `${formatNative(coin.valueAtomic)} ${asset}`
  // Token UTXOs aren't selectable for coin-control (which builds a native send); they
  // can still be labelled and frozen.
  const selectable = ordinaryCoinAvailable(coin) && !coin.maturityUnknown && tokenAsset === undefined
  const notes = blockers(coin, tokenAsset !== undefined)
  const immature = !isMature(coin)
  const described = [notes.length > 0 ? `${id}-notes` : '', coin.frozen ? `${id}-frozen` : '', immature ? `${id}-maturity` : ''].filter(Boolean).join(' ')
  return (
    <li className="coin-row" data-frozen={coin.frozen ? 'true' : undefined}>
      <input
        type="checkbox"
        className="coin-check"
        checked={selected}
        disabled={!selectable}
        onChange={onToggleSelect}
        aria-label={`Select ${name}, ${amount}`}
        aria-describedby={described === '' ? undefined : described}
      />

      <div className="coin-main">
        {editing ? (
          <LabelInput
            compact
            defaultValue={coin.label ?? ''}
            onCommit={(value) => {
              onLabel(value)
              setEditing(false)
            }}
            onCancel={() => { setEditing(false); requestAnimationFrame(() => editButton.current?.focus()) }}
            placeholder="Add label"
            aria-label="Coin label"
          />
        ) : (
          <>
            <div className="coin-line">
              <span className="coin-name">{name}</span>
              <IconButton ref={editButton} className="coin-pencil" onClick={() => setEditing(true)} label={`Edit label of ${name}`} hint="Edit label">
                <PencilIcon size={13} />
              </IconButton>
              {coin.frozen && (
                <Pill tone="frozen" icon={<SnowIcon size={13} />}>
                  Frozen
                </Pill>
              )}
            </div>
            <div className="coin-line coin-line--sub">
              <span className="coin-address">{coin.address}</span>
              {coin.algo === 'falcon512' && <Pill tone="pq">PQ</Pill>}
            </div>
            {notes.length > 0 && (
              <div id={`${id}-notes`} className="coin-notes" title={coin.reservedBy}>
                {notes.map((note) => <span key={note}>{note}</span>)}
              </div>
            )}
            {coin.frozen && <span id={`${id}-frozen`} className="sr-only">Frozen, unfreeze to select</span>}
          </>
        )}
      </div>

      <div className="coin-value">
        <div className="coin-amount">{amount}</div>
        <div className="coin-confirmations" data-pending={coin.confirmations > 0 ? undefined : 'true'}>{coin.confirmations > 0 ? `${String(coin.confirmations)} conf` : 'Pending'}</div>
        {immature && <div id={`${id}-maturity`} className="coin-maturity">{coin.maturityUnknown ? 'Maturity unavailable' : `Matures at ${new Date(coin.maturesAt! * 1000).toLocaleString()}`}</div>}
      </div>

      <IconButton className="coin-freeze" onClick={onToggleFreeze} label={`Freeze ${name}`} hint={coin.frozen ? 'Unfreeze' : 'Freeze'} aria-pressed={coin.frozen}>
        <SnowIcon size={16} />
      </IconButton>
    </li>
  )
}
