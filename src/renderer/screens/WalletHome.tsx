import { useState } from 'react'
import type { HistoryItem, TokenBalance } from '../../shared/protocol'
import { TxDetailDrawer } from '../components/TxDetailDrawer'
import { TxLabelLine } from '../components/TxLabelLine'
import { KeyOwnerBadge } from '../components/KeyOwnerBadge'
import { formatNative, formatToken, historyAmount, shortHash } from '../lib/format'
import { useActiveWallet, useAssetLabel, useHistory, useSummary, useTokens } from '../lib/walletData'
import { AtomIcon, Button, ChevRightIcon, ReceiveIcon, Screen, SendIcon, TokenGlyph } from '../ui'
import './WalletHome.css'

// Unlocked dashboard: a balance hero + quick actions + recent activity, matching
// the design's exact spec. Reads come from the shared wallet-data cache (served
// instantly on revisit, refreshed in the background); it holds no keys.
export function WalletHome({ onSend, onReceive, onReceiveFalcon, onSeeAll, onSendToken, onStake }: { onSend: () => void; onReceive: () => void; onReceiveFalcon: () => void; onSeeAll: () => void; onSendToken: (token: TokenBalance) => void; onStake?: () => void }) {
  const { data: summary, loading } = useSummary()
  const { data: historyData, error } = useHistory()
  const history = historyData?.items
  const { data: tokens } = useTokens()
  const [openTx, setOpenTx] = useState<HistoryItem | null>(null)
  const asset = useAssetLabel()
  const activeWallet = useActiveWallet()
  // Single-key wallets cannot derive another algorithm. Only show the shortcut
  // for seed wallets and imported Falcon owners, regardless of address length.
  const hasFalcon = activeWallet?.kind === 'seed' || (activeWallet?.kind === 'key' && activeWallet.ownerAlgo === 'falcon512')
  const delegated = activeWallet?.delegatePubkeyhash !== undefined

  return (
    <Screen>
      <div style={{ padding: '28px 32px 44px' }}>
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', justifyContent: 'center', flexWrap: 'wrap' }}>
          {/* Main column: balance hero + recent activity */}
          <div style={{ flex: '1 1 0', minWidth: 380, width: '100%' }}>
            <section className="wallet-hero" aria-labelledby="wallet-balance-title">
              <div className="wallet-hero-head">
                <h2 id="wallet-balance-title" className="wallet-hero-title">Total balance</h2>
                <KeyOwnerBadge wallet={activeWallet} />
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                {summary !== undefined ? (
                  <>
                    <span style={{ fontFamily: 'var(--display-font)', fontSize: 42, fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--ink-900)', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                      {formatNative(summary.balanceAtomic)}
                    </span>
                    <span style={{ fontSize: 18, fontWeight: 600, color: 'var(--ink-500)' }}>{asset}</span>
                  </>
                ) : (
                  <span style={{ fontSize: 42, fontWeight: 600, color: 'var(--ink-500)', lineHeight: 1 }}>{loading ? '…' : '—'}</span>
                )}
              </div>
              {summary?.delegatedAtomic !== undefined && <p style={{ fontSize: 13, color: 'var(--ink-500)', marginBottom: 0 }}>
                Ordinary: {formatNative(summary.ordinaryAtomic ?? '0')} {asset} · Delegated: {formatNative(summary.delegatedAtomic)} {asset}
              </p>}
              <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
                <Button onClick={onSend}>
                  <SendIcon size={16} />
                  Send
                </Button>
                <Button variant="secondary" onClick={onReceive}>
                  <ReceiveIcon size={16} />
                  Receive
                </Button>
                {onStake !== undefined && <Button variant="secondary" onClick={onStake}>Staking</Button>}
              </div>
            </section>

            {error !== undefined && (
              <div className="field-hint field-hint--error" style={{ marginTop: 14 }}>
                {error.message}
              </div>
            )}

            {/* Recent activity */}
            <section className="wallet-card wallet-card--activity" aria-labelledby="wallet-activity-title">
              <div className="wallet-card-head">
                <h2 id="wallet-activity-title" className="wallet-card-title">Recent activity</h2>
                <button type="button" className="wallet-card-link" onClick={onSeeAll}>
                  View all
                </button>
              </div>
              {history === undefined && error === undefined && <Note>Loading…</Note>}
              {history !== undefined && history.length === 0 && <Note>No transactions yet.</Note>}
              {history?.slice(0, 6).map((tx) => (
                <ActivityRow key={tx.txid} tx={tx} onOpen={() => setOpenTx(tx)} />
              ))}
            </section>
          </div>

          {/* Aside: tokens + post-quantum card (wraps below on narrow widths) */}
          <div style={{ width: 320, flex: 'none', display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Only real tokens - the native coin lives in the hero */}
            {tokens !== undefined && tokens.length > 0 && (
              <section className="wallet-card" aria-labelledby="wallet-tokens-title">
                <div className="wallet-card-head">
                  <h2 id="wallet-tokens-title" className="wallet-card-title">Tokens</h2>
                </div>
                {tokens.map((t) => (
                  <TokenRow key={t.id} token={t} onSend={() => onSendToken(t)} />
                ))}
              </section>
            )}

            {hasFalcon && <section className="wallet-card wallet-card--pq" aria-labelledby="wallet-pq-title">
              <div className="wallet-pq-head">
                <span className="wallet-pq-icon">
                  <AtomIcon size={20} />
                </span>
                <h2 id="wallet-pq-title" className="wallet-pq-title">{delegated ? 'Falcon-512 owner' : 'Post-quantum secure'}</h2>
              </div>
              <p style={{ fontSize: 13, color: 'var(--ink-500)', lineHeight: 1.55, margin: '13px 0 0' }}>{delegated ? 'Your owner key uses Falcon-512 signatures. The delegate has separate permission to stake this address.' : 'Your keys are protected by Falcon-512 signatures — safe against future quantum attacks.'}</p>
              <button type="button" onClick={onReceiveFalcon} style={{ marginTop: 14, border: 'none', background: 'transparent', color: 'var(--pq)', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
                {delegated ? 'View your delegated address →' : 'View your Falcon address →'}
              </button>
            </section>}
          </div>
        </div>
      </div>
      {openTx !== null && <TxDetailDrawer tx={openTx} onClose={() => setOpenTx(null)} />}
    </Screen>
  )
}

function Note({ children }: { children: string }) {
  return <div style={{ padding: '0 18px 16px', fontSize: 13, color: 'var(--ink-500)' }}>{children}</div>
}

function ActivityRow({ tx, onOpen }: { tx: HistoryItem; onOpen: () => void }) {
  const incoming = tx.direction === 'in'
  const asset = useAssetLabel()
  return (
    <div
      className="activity-row"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 18px', borderTop: '1px solid var(--border)', cursor: 'pointer' }}
    >
      <span
        style={{
          width: 38,
          height: 38,
          borderRadius: 11,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: incoming ? 'color-mix(in srgb, var(--success) 15%, transparent)' : 'var(--well)',
          color: incoming ? 'var(--success)' : 'var(--ink-700)',
        }}
      >
        {incoming ? <ReceiveIcon size={18} /> : <SendIcon size={18} />}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <TxLabelLine
          tx={tx}
          sub={
            <div style={{ fontSize: 12, color: 'var(--ink-500)', fontFamily: 'var(--mono)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {shortHash(tx.txid)}
              {tx.confirmed ? '' : ' · pending'}
            </div>
          }
        />
      </div>
      <div style={{ textAlign: 'right', flex: 'none' }}>
        <div style={{ fontSize: 14, fontWeight: 600, fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums', color: incoming ? 'var(--success)' : 'var(--ink-900)' }}>
          {incoming ? '+' : '−'}
          {historyAmount(tx, asset)}
        </div>
        {/* A token send's native fee isn't part of the token headline — surface it. */}
        {tx.direction === 'out' && tx.tokenId !== undefined && (
          <div style={{ fontSize: 11, marginTop: 2, color: 'var(--ink-500)', fontFamily: 'var(--mono)' }}>fee {formatNative(tx.feeAtomic)} {asset}</div>
        )}
      </div>
    </div>
  )
}

function TokenRow({ token, onSend }: { token: TokenBalance; onSend: () => void }) {
  const sym = token.symbol ?? token.name ?? 'Token'
  return (
    <button type="button" className="tokrow" onClick={onSend} title={`Send ${sym}`}>
      <span className="sr-only">Send</span>
      <TokenGlyph token={token} size={34} />
      <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-900)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{token.name ?? token.symbol ?? 'Token'}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-500)', marginTop: 1, fontFamily: token.symbol !== undefined ? undefined : 'var(--mono)' }}>{token.symbol ?? shortHash(token.id)}</div>
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums', color: 'var(--ink-900)' }}>{formatToken(token.amountAtomic, token.decimals)}</div>
      <span className="tokrow-go" aria-hidden="true">
        <ChevRightIcon size={16} />
      </span>
    </button>
  )
}
