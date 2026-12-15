import { TouchIdSettings, refreshTouchId } from '../components/WalletTouchId'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Contact, NodeKind, NodeSettings, WalletBackup, WalletInfo, WalletPublicData } from '../../shared/protocol'
import { PrivacyNote, SensitiveContent } from '../components/SensitiveContent'
import { RecoveryPhrase } from '../components/RecoveryPhrase'
import { useSensitiveSession } from '../lib/useSensitiveSession'
import type { SensitiveTicket } from '../lib/sensitiveSession'
import { useOperation } from '../lib/useOperation'
import { useFieldErrors } from '../lib/useFieldErrors'
import { passwordError } from '../lib/passwordError'
import { brand } from '../brand'
import { AddWalletDialog } from '../components/AddWalletDialog'
import { setAdvancedMode, useAdvancedMode } from '../lib/prefs'
import { wallet } from '../lib/wallet'
import { useFixedStakingAddresses } from '../lib/fixedStakingAddresses'
import { networkLabel, nodeDotColor, nodeSyncPercent, pollNode, probeNode, resetWalletData, setContacts as cacheSetContacts, setWallets, useActiveWallet, useAddressPlaceholder, useContacts, useNodeStatus, useWallets, type NodeStatusSnapshot } from '../lib/walletData'
import { Button, CheckIcon, ContactDialog, EyeIcon, GlobeIcon, KeyIcon, Modal, OnionIcon, PasswordField, PasswordStrength, PencilIcon, Pill, PlusIcon, RetryIcon, Screen, SegmentedButtons, ServerIcon, ShieldIcon, Switch, TextArea, TextField, TrashIcon, WalletIcon } from '../ui'
import './Settings.css'

// Settings: network status, device security, selected-wallet backup, and contacts.
// Secret backups require fresh password authentication. Every key operation
// runs in main; the renderer only collects input and shows results. Each section
// is a single card with a header and divided rows, matching the design.
export function Settings() {
  return (
    <Screen>
      <div style={{ padding: 40, maxWidth: 560, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <AccountsCard />
        <NetworkCard />
        <SecurityCard />
        <WalletBackupCard />
        <ContactsCard />
        <PreferencesCard />
      </div>
    </Screen>
  )
}

function SectionCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <h2 className="settings-card-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Row({ title, detail, detailTone, action }: { title: string; detail: ReactNode; detailTone?: 'warning'; action?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-900)' }}>{title}</div>
        <div style={{ fontSize: 12, color: detailTone === 'warning' ? 'var(--warning)' : 'var(--ink-500)', marginTop: 2 }}>{detail}</div>
      </div>
      {action}
    </div>
  )
}

// Host portion of a URL for compact display; falls back to the raw string.
function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

// Connect to bundled public nodes or a user-provided Esplora REST endpoint.
// The live status row and title bar read the shared node-status store.
function NetworkCard() {
  const [settings, setSettings] = useState<NodeSettings | null>(null)
  const [editing, setEditing] = useState(false)
  const [addingCustom, setAddingCustom] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const node = useNodeStatus()
  const list = useRef<HTMLUListElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const focusAfter = useRef<'current' | 'add' | null>(null)

  useEffect(() => {
    void wallet
      .getNode()
      .then(setSettings)
      .catch(() => {})
    void pollNode()
  }, [])

  useLayoutEffect(() => {
    const target = focusAfter.current
    focusAfter.current = null
    if (target === 'current') list.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
    else if (target === 'add') addButton.current?.focus()
  }, [settings])

  // After any node change: adopt the new settings, refetch chain data, and re-probe the
  // node with a loader (the fresh endpoint may answer slowly).
  const applySettings = (s: NodeSettings): void => {
    setError(null)
    setSettings(s)
    resetWalletData()
    void probeNode()
  }

  async function change(request: () => Promise<NodeSettings>, then: 'current' | 'add', failure: string): Promise<void> {
    if (pending.current) return
    pending.current = true
    setError(null)
    try {
      const next = await request()
      focusAfter.current = then
      applySettings(next)
    } catch {
      setError(failure)
    } finally {
      pending.current = false
    }
  }
  const switchTo = (kind: NodeKind, url?: string): void => void change(() => wallet.selectNode(kind, url), 'current', 'Could not switch the node. Try again.')
  const removeCustom = (url: string): void => void change(() => wallet.removeCustomNode(url), 'add', 'Could not remove the node. Try again.')

  const selected = settings?.selected ?? 'public'
  const publicNodes = settings?.publicNodes ?? []
  const hasOwn = settings?.ownUrl !== undefined
  return (
    <SectionCard title="Network & connection">
      {settings !== null && publicNodes.length === 0 && (
        <p className="node-note">
          This build ships no public node for {networkLabel(settings.network).toLowerCase()} — add one below, or point the wallet at your own node.
        </p>
      )}
      <ul className="node-list" ref={list}>
        {settings === null ? (
          <NodeRow icon={<GlobeIcon size={18} />} name="Public node" detail={['…']} />
        ) : (
          publicNodes.map((p) => (
            <NodeRow
              key={p.url}
              icon={<GlobeIcon size={18} />}
              name={p.name}
              detail={[hostOf(p.url), 'Esplora REST', p.operator]}
              current={selected === 'public' && settings.selectedPublicUrl === p.url}
              use={{ label: `Use ${p.name}`, run: () => switchTo('public', p.url) }}
            />
          ))
        )}
        <NodeRow
          icon={<ServerIcon size={18} />}
          name="Your own node"
          detail={settings === null ? ['…'] : settings.ownUrl !== undefined ? [hostOf(settings.ownUrl), 'REST', ...(settings.hasAuth ? ['auth'] : [])] : ['Not set', 'REST']}
          current={selected === 'own'}
          use={hasOwn ? { label: 'Use your own node', run: () => switchTo('own') } : undefined}
          action={
            settings !== null && (
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)} aria-label={hasOwn ? 'Edit your own node' : 'Set up your own node'}>
                {hasOwn ? <PencilIcon size={14} /> : <PlusIcon size={14} />}
                {hasOwn ? 'Edit' : 'Set up'}
              </Button>
            )
          }
        />
        {(settings?.customNodes ?? []).map((c) => {
          const name = c.name ?? hostOf(c.url)
          return (
            <NodeRow
              key={c.url}
              icon={<GlobeIcon size={18} />}
              name={name}
              detail={[hostOf(c.url), 'Esplora REST', 'added by you']}
              current={selected === 'custom' && settings?.selectedCustomUrl === c.url}
              use={{ label: `Use ${name}`, run: () => switchTo('custom', c.url) }}
              action={
                <Button variant="secondary" size="sm" onClick={() => removeCustom(c.url)} aria-label={`Remove ${name}`}>
                  <TrashIcon size={14} />
                </Button>
              }
            />
          )
        })}
      </ul>
      {error !== null && (
        <p role="alert" className="node-error">
          {error}
        </p>
      )}
      <div className="node-add">
        <Button ref={addButton} variant="secondary" size="sm" onClick={() => setAddingCustom(true)}>
          <PlusIcon size={14} />
          Add public node
        </Button>
      </div>
      <NodeStatusRow snap={node} onRetry={() => void probeNode()} />
      <TorRow />
      <NetworkRow network={settings?.network} />
      <NetworkFootnote />
      <EditOwnNodeModal open={editing} settings={settings} onClose={() => setEditing(false)} onChanged={applySettings} />
      <AddCustomNodeModal open={addingCustom} onClose={() => setAddingCustom(false)} onChanged={applySettings} />
    </SectionCard>
  )
}

// Add a community public node: an Esplora REST base URL and an optional label.
// The URL is probed by main before it is saved (reachability + right chain);
// there is no protocol choice — the wallet speaks Esplora only — and no
// credentials (auth belongs to the own-node slot).
function AddCustomNodeModal({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: (s: NodeSettings) => void }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = useFieldErrors({ url: url.trim() === '' ? 'Enter a node URL.' : null })

  const close = (): void => {
    setUrl('')
    setName('')
    setError(null)
    check.reset()
    onClose()
  }

  const submit = async (): Promise<void> => {
    if (busy || !check.submit()) return
    setBusy(true)
    setError(null)
    try {
      onChanged(await wallet.addCustomNode(url.trim(), name.trim() === '' ? undefined : name.trim()))
      close()
    } catch (e) {
      if (!check.report(e, { url: 'url' })) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      busy={busy}
      onClose={close}
      onSubmit={() => void submit()}
      error={error}
      title="Add a public node"
      subtitle="A community-hosted Esplora REST endpoint. It is checked before being added and joins the failover list."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Check & add'}
          </Button>
        </>
      }
    >
      <div className="form-fields">
        <TextField label="Node URL" mono required value={url} onChange={(e) => { setUrl(e.target.value); setError(null) }} placeholder="https://node.example.org" aria-label="Public node URL"
          state={error !== null ? 'error' : 'default'} {...check.field('url')} />
        <TextField label="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} placeholder="Community node" />
      </div>
    </Modal>
  )
}

function NodeRow({ icon, name, detail, current = false, use, action }: { icon: ReactNode; name: string; detail: readonly string[]; current?: boolean; use?: { label: string; run: () => void }; action?: ReactNode }) {
  return (
    <li className="node-row" aria-current={current ? 'true' : undefined} tabIndex={current ? -1 : undefined}>
      <span className="node-icon">{icon}</span>
      <div className="node-text">
        <div className="node-name">{name}</div>
        <div className="node-detail">
          {detail.map((part, i) => (
            <Fragment key={i}>
              {i > 0 && ' '}
              <span>{part}</span>
            </Fragment>
          ))}
        </div>
      </div>
      {current ? (
        <span className="node-current">
          <CheckIcon size={14} />
          In use
        </span>
      ) : use !== undefined ? (
        <Button variant="secondary" size="sm" aria-label={use.label} onClick={use.run}>
          Use
        </Button>
      ) : null}
      {action}
    </li>
  )
}

// Live connection indicator: a loader while re-probing, then "Connected · block N · NN ms",
// "Syncing NN%" with a progress bar, or "Offline".
function NodeStatusRow({ snap, onRetry }: { snap: NodeStatusSnapshot; onRetry: () => void }) {
  const { status, checking } = snap
  // Re-probe in progress (after a node change), or first load — show a loader, not a
  // stale value.
  if (checking || status === null) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
        <span className="spinner spinner--xs" aria-hidden="true" />
        <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 500, color: 'var(--ink-500)' }}>Checking node…</div>
      </div>
    )
  }
  const reachable = status.reachable === true
  const syncing = status.syncing === true
  const dot = nodeDotColor(snap)
  const pct = nodeSyncPercent(snap)
  let line: string
  if (!reachable) {
    line = 'Offline — node unreachable'
  } else {
    const parts = [syncing ? (pct !== null ? `Syncing ${String(pct)}%` : 'Syncing') : 'Connected']
    if (status.blockHeight !== undefined && status.blockHeight >= 0) parts.push(`block ${status.blockHeight.toLocaleString('en-US')}`)
    if (status.latencyMs !== undefined) parts.push(`${String(status.latencyMs)} ms`)
    line = parts.join(' · ')
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
      <span aria-hidden="true" style={{ width: 9, height: 9, flex: 'none', borderRadius: '50%', background: dot, boxShadow: `0 0 0 3px color-mix(in srgb, ${dot} 22%, transparent)` }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--ink-900)' }}>{line}</div>
        {status.url !== '' && <div style={{ fontSize: 12, color: 'var(--ink-500)', fontFamily: 'var(--mono)' }}>{hostOf(status.url)}</div>}
        {syncing && pct !== null && (
          <div style={{ height: 3, borderRadius: 2, background: 'var(--well)', overflow: 'hidden', marginTop: 8 }}>
            <div style={{ height: '100%', width: `${String(pct)}%`, background: 'var(--warning)', borderRadius: 2, transition: 'width .4s ease' }} />
          </div>
        )}
      </div>
      {!reachable && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RetryIcon size={14} />
          Retry
        </Button>
      )}
    </div>
  )
}

// Tor toggle - placeholder until routing lands; the switch is disabled.
function TorRow() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 18px', borderTop: '1px solid var(--border)', opacity: 0.55 }}>
      <span style={{ display: 'flex', color: 'var(--ink-500)' }}>
        <OnionIcon size={18} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--ink-900)', display: 'flex', alignItems: 'center', gap: 8 }}>
          Route all traffic through Tor <Pill tone="neutral">Soon</Pill>
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-500)', marginTop: 2 }}>Hides your IP from the server. Slower.</div>
      </div>
      <Switch checked={false} onChange={() => {}} disabled label="Route all traffic through Tor" />
    </div>
  )
}

// Network switch. The network is a per-process profile: choosing the other
// chain persists the choice and RESTARTS the app (a session is never
// multi-network). Each network keeps its own wallets/settings on disk;
// nothing is deleted by switching. Custom stays for a future regtest profile.
function NetworkRow({ network }: { network?: 'mainnet' | 'testnet' }) {
  const [target, setTarget] = useState<'mainnet' | 'testnet' | null>(null)
  const [switching, setSwitching] = useState(false)

  const confirmSwitch = (): void => {
    if (target === null) return
    setSwitching(true)
    // Fire-and-forget: main writes the profile and relaunches the app.
    void wallet.setNetwork(target).catch(() => setSwitching(false))
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--ink-900)' }}>Network</div>
        <div style={{ fontSize: 12, color: 'var(--ink-500)', marginTop: 2 }}>Switching restarts the app; each network keeps its own wallets</div>
      </div>
      <SegmentedButtons<'mainnet' | 'testnet' | 'custom'>
        ariaLabel="Network"
        value={network ?? 'mainnet'}
        onChange={(v) => {
          if (v !== 'custom' && network !== undefined && v !== network) setTarget(v)
        }}
        options={[
          { value: 'mainnet', label: 'Mainnet' },
          { value: 'testnet', label: 'Testnet' },
          { value: 'custom', label: 'Custom', disabled: true },
        ]}
      />
      <Modal
        open={target !== null}
        busy={switching}
        onClose={() => setTarget(null)}
        title={`Switch to ${target === 'testnet' ? 'Testnet' : 'Mainnet'}?`}
        subtitle="The app will restart on the selected network."
        footer={
          <>
            <Button variant="secondary" disabled={switching} onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button disabled={switching} onClick={confirmSwitch}>
              {switching ? 'Restarting…' : 'Switch & restart'}
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-700)', lineHeight: 1.55 }}>
          Wallets, contacts and node settings are kept separately per network. Nothing is
          deleted: everything from the current network stays on this computer and reappears
          when you switch back.
        </p>
      </Modal>
    </div>
  )
}

function NetworkFootnote() {
  return (
    <div style={{ display: 'flex', gap: 10, padding: '14px 18px', borderTop: '1px solid var(--border)' }}>
      <span style={{ display: 'flex', color: 'var(--ink-300)', flex: 'none', marginTop: 1 }}>
        <ShieldIcon size={15} />
      </span>
      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-500)', lineHeight: 1.5 }}>Using your own node — optionally over Tor — means you don&apos;t reveal your addresses or IP to a third-party server.</p>
    </div>
  )
}

// Set or change the user's own-node URL. The node is probed (and its network checked)
// before switching; "Remove" drops it and falls back to the public node.
function EditOwnNodeModal({ open, settings, onClose, onChanged }: { open: boolean; settings: NodeSettings | null; onClose: () => void; onChanged: (s: NodeSettings) => void }) {
  const [url, setUrl] = useState('')
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rejected, setRejected] = useState(false)
  const check = useFieldErrors({ url: url.trim() === '' ? 'Enter a node URL.' : null })
  const { reset } = check
  const hasOwn = settings?.ownUrl !== undefined
  const hasAuth = settings?.hasAuth === true

  useEffect(() => {
    if (!open) return
    setUrl(settings?.ownUrl ?? '')
    setUser(settings?.authUser ?? '')
    setPassword('')
    setError(null)
    setRejected(false)
    setBusy(false)
    reset()
  }, [open, settings, reset])

  async function save(): Promise<void> {
    if (busy || !check.submit()) return
    setBusy(true)
    setError(null)
    setRejected(false)
    try {
      // Blank password keeps any saved credential (it's never shown here); a value replaces it.
      onChanged(await wallet.setOwnNode(url.trim(), user.trim() === '' ? undefined : user.trim(), password === '' ? undefined : password))
      onClose()
    } catch (e) {
      if (!check.report(e, { url: 'url' })) {
        setError(e instanceof Error ? e.message : 'Could not reach that node.')
        setRejected(true)
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (busy) return
    setBusy(true)
    setError(null)
    setRejected(false)
    try {
      onChanged(await wallet.clearOwnNode())
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the node.')
    } finally {
      setBusy(false)
    }
  }

  const footer = (
    <>
      {hasOwn ? (
        <Button variant="secondary" className="modal-action" disabled={busy} onClick={() => void remove()}>
          Remove
        </Button>
      ) : (
        <Button variant="secondary" className="modal-action" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      )}
      <Button type="submit" className="modal-action" disabled={busy}>
        {busy ? 'Connecting…' : 'Save'}
      </Button>
    </>
  )

  return (
    <Modal open={open} busy={busy} onClose={onClose} onSubmit={() => void save()} error={error} title="Your own node" subtitle={`Point the wallet at your own Esplora REST node (e.g. a local ${brand.assetName} node)`} width={460} footer={footer}>
      <div className="form-fields">
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-500)', lineHeight: 1.5 }}>The node is checked before switching. Your node fully replaces the public one — no fallback. Enable the REST API on your node (port {brand.nodeRestPort}).</p>
        <TextField label="Node URL" required value={url} onChange={(e) => { setUrl(e.target.value); setError(null); setRejected(false) }} placeholder={`http://127.0.0.1:${String(brand.nodeRestPort)}`} mono
          state={rejected ? 'error' : 'default'} {...check.field('url')} />
        <div style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
        <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-500)', lineHeight: 1.5 }}>Optional — only if your node sits behind HTTP Basic auth (e.g. a reverse proxy). The password is stored encrypted.</p>
        <TextField label="Username" value={user} onChange={(e) => setUser(e.target.value)} placeholder="Optional" aria-label="Node username" autoComplete="off" />
        <PasswordField label="Password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={hasAuth ? 'Saved — leave blank to keep' : 'Optional'} aria-label="Node password" />
      </div>
    </Modal>
  )
}

// Display preferences. "Advanced mode" reveals Sparrow-style technical detail in
// the transaction drawer (scripts, signatures, outpoints, raw hex); off by default.
function PreferencesCard() {
  const advanced = useAdvancedMode()
  return (
    <SectionCard title="Preferences">
      <Row
        title="Advanced mode"
        detail="Show technical transaction details — scripts, signatures, outpoints and raw hex — in the transaction view."
        action={<Switch checked={advanced} onChange={setAdvancedMode} label="Advanced mode" />}
      />
    </SectionCard>
  )
}

function SecurityCard() {
  const [changeOpen, setChangeOpen] = useState(false)
  return (
    <SectionCard title="Security">
      <Row title="Change password" detail="Update the password that unlocks this device."
        action={<Button variant="secondary" size="sm" onClick={() => setChangeOpen(true)}>Change</Button>} />
      <ChangePasswordModal open={changeOpen} onClose={() => setChangeOpen(false)} />
      {window.walletTouchId && <TouchIdSettings />}
    </SectionCard>
  )
}

function WalletBackupCard() {
  const active = useActiveWallet()
  // A different wallet mounts a fresh card and fresh dialogs, with no old state.
  return active ? <BackupCard key={active.id} active={active} /> : null
}

function BackupCard({ active }: { active: WalletInfo }) {
  const [revealOpen, setRevealOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const fixedStaking = useFixedStakingAddresses()
  const isKey = active.kind === 'key'
  return (
    <SectionCard title="Wallet backup">
      <Row title={active.label} detail={isKey ? 'Imported private key' : active.kind === 'watch' ? 'Watch-only wallet' : 'Recovery phrase wallet'} />
      {active.kind !== 'watch' && <Row
        title={isKey ? 'Private key' : 'Recovery phrase'}
        detail={isKey ? "Back up this private key and its algorithm. Your main wallet’s recovery phrase does not restore this wallet."
          : 'This phrase restores this wallet only. Imported wallets need their own backups.'}
        detailTone="warning"
        action={<Button variant="secondary" size="sm" onClick={() => setRevealOpen(true)}>Reveal</Button>} />}
      {!isKey && <Row title={active.kind === 'watch' ? 'Export public data' : 'Export watch descriptor'}
        detail={active.kind === 'watch' ? 'This wallet has no private keys. Public data restores watch-only access.'
          : `Public data follows the exported addresses. It cannot restore spending access${fixedStaking ? ' or fixed HD staking addresses' : ''}.`}
        action={<Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>Export</Button>} />}
      {revealOpen && active.kind !== 'watch' && <RevealBackupDialog active={active} onClose={() => setRevealOpen(false)} />}
      {exportOpen && <ExportPublicDialog active={active} onClose={() => setExportOpen(false)} />}
    </SectionCard>
  )
}

function RevealBackupDialog({ active, onClose }: { active: WalletInfo; onClose: () => void }) {
  const [pw, setPw] = useState('')
  const [backup, setBackup] = useState<WalletBackup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const check = useFieldErrors({ password: pw === '' ? 'Enter your wallet password.' : null })
  const access = useSensitiveSession('reveal', true, () => {
    setPw(''); setBackup(null); setError(null); setBusy(false); pending.current = false; check.reset()
  })
  const isKey = active.kind === 'key'
  const close = (): void => { access.controller.stop('closed'); onClose() }
  async function reveal(): Promise<void> {
    if (pending.current || !check.submit()) return
    pending.current = true
    setBusy(true)
    setError(null)
    let ticket: SensitiveTicket | null = null
    try {
      if (!(await access.controller.begin('reveal'))) return
      ticket = access.controller.ticket()
      if (!ticket) return
      const result = await wallet.revealBackup(active.id, pw, ticket.sessionId)
      if (!access.controller.current(ticket)) return
      if (result.walletId !== active.id || result.kind !== active.kind) throw new Error('Backup context changed.')
      setBackup(result)
      setPw('')
    } catch (error) {
      if (!access.controller.current(ticket)) return
      setError(error instanceof Error && error.name === 'Error' ? 'Could not read this wallet’s backup. Try again.' : passwordError(error))
      setPw('')
    } finally {
      if (ticket === null || access.controller.current(ticket)) { pending.current = false; setBusy(false) }
    }
  }
  const shown = access.active && backup !== null
  const footer = shown ? <Button fullWidth onClick={close}>Done</Button> : (
    <>
      <Button variant="secondary" className="modal-action" onClick={close}>Cancel</Button>
      <Button type="submit" className="modal-action" disabled={busy || access.capture === 'loading'}>
        {busy ? 'Checking…' : isKey ? 'Show private key' : 'Show recovery phrase'}
      </Button>
    </>
  )
  return (
    <Modal open busy={busy} cancelable onClose={close} onSubmit={shown ? undefined : () => void reveal()} error={shown ? null : error}
      title={isKey ? 'Reveal private key' : 'Reveal recovery phrase'} subtitle={active.label} width={500} footer={footer}>
      {shown ? (
        <>
          {backup.kind === 'key' && <div style={{ fontSize: 12, overflowWrap: 'anywhere', marginBottom: 12 }}>
            <div>Algorithm: {backup.algo === 'falcon512' ? 'Falcon-512' : backup.algo === 'schnorr' ? 'Schnorr' : 'ECDSA'}</div>
            <div>Network: {backup.network}</div><div>Address: {backup.address}</div>
          </div>}
          <SensitiveContent access={access}>
            {backup.kind === 'seed' ? <>
              <RecoveryPhrase words={backup.mnemonic.split(' ')} shown />
              {backup.passphrase !== undefined && <>
                <p className="field-hint">Both the recovery phrase and this passphrase are required to restore this wallet.</p>
                <SecretText label="BIP39 passphrase" value={backup.passphrase} />
              </>}
            </> : <SecretText label="Private key (WIF)" value={backup.wif} />}
          </SensitiveContent>
        </>
      ) : (
        <div className="form-fields">
          <PrivacyNote access={access} />
          <PasswordField label="Wallet password" required value={pw} onChange={(event) => { setPw(event.target.value); setError(null) }} autoComplete="current-password"
            state={error ? 'error' : 'default'} {...check.field('password')} />
        </div>
      )}
    </Modal>
  )
}

function SecretText({ label, value }: { label: string; value: string }) {
  return <div role="group" aria-label={label} style={{ userSelect: 'none', marginTop: 12 }}>
    <div className="field-label">{label}</div>
    <div data-testid="backup-secret" style={{ fontFamily: 'var(--mono)', fontSize: 13, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '35vh', overflowY: 'auto', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }}>{value}</div>
  </div>
}

function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <ChangePasswordDialog onClose={onClose} /> : null
}

function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const operation = useOperation()
  const { busy } = operation
  const close = (): void => { if (!operation.pending.current) { setCurrent(''); setNext(''); setConfirm(''); onClose() } }
  const check = useFieldErrors({
    current: current === '' ? 'Enter your current password.' : null,
    next: next === '' ? 'Enter a new password.' : next.length < 8 ? 'Use at least 8 characters.' : null,
    confirm: confirm === '' ? 'Enter the new password again.' : next !== confirm ? "Passwords don't match." : null,
  })

  async function submit(): Promise<void> {
    if (operation.pending.current || !check.submit() || !operation.start()) return
    setError(null)
    try {
      await wallet.changePassword(current, next)
      refreshTouchId()
      if (!operation.current()) return
      setCurrent(''); setNext(''); setConfirm('')
      onClose()
    } catch (e) {
      if (operation.current()) setError(passwordError(e))
    } finally {
      operation.finish()
    }
  }

  const footer = (
    <>
      <Button variant="secondary" className="modal-action" disabled={busy} onClick={close}>
        Cancel
      </Button>
      <Button type="submit" className="modal-action" disabled={busy}>
        {busy ? 'Saving…' : 'Update password'}
      </Button>
    </>
  )

  return (
    <Modal open busy={busy} onClose={close} onSubmit={() => void submit()} error={error} title="Change password" width={420} footer={footer}>
      <div className="form-fields">
        <PasswordField label="Current password" required value={current} onChange={(e) => { setCurrent(e.target.value); setError(null) }} placeholder="Current password"
          state={error !== null ? 'error' : 'default'} {...check.field('current')} />
        <div>
          <PasswordField autoComplete="new-password" label="New password" required value={next} onChange={(e) => setNext(e.target.value)} hint="At least 8 characters." {...check.field('next')} />
          {next.length > 0 && <PasswordStrength password={next} />}
        </div>
        <PasswordField autoComplete="new-password" label="Confirm new password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter new password"
          {...check.field('confirm')} />
      </div>
    </Modal>
  )
}

function ExportPublicDialog({ active, onClose }: { active: WalletInfo; onClose: () => void }) {
  const [data, setData] = useState<WalletPublicData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const fixedStaking = useFixedStakingAddresses()
  const generation = useRef(0)
  useEffect(() => {
    const current = ++generation.current
    void wallet.exportPublicData(active.id).then((result) => {
      if (generation.current !== current) return
      if (result.walletId !== active.id) throw new Error('Wallet changed.')
      setData(result)
    }).catch(() => {
      if (generation.current === current) setError('Could not export this wallet’s public data.')
    })
    return () => { generation.current = current + 1 }
  }, [active.id])
  async function copy(): Promise<void> {
    if (!data) return
    const current = generation.current
    try {
      await navigator.clipboard.writeText(data.text)
      if (current === generation.current) setCopied(true)
    } catch { if (current === generation.current) setError('Could not copy the public data.') }
  }
  const addresses = data?.kind === 'addresses'
  return <Modal open lightDismiss onClose={onClose} title={addresses ? 'Watch addresses' : 'Watch descriptor'}
    subtitle={active.label} width={460} footer={<>
      <Button variant="secondary" style={{ flex: 1 }} onClick={onClose}>Close</Button>
      <Button style={{ flex: 1 }} disabled={!data} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
    </>}>
    <p className="field-hint">Public data restores watch-only access, not spending access.{fixedStaking && ' Public descriptors do not include fixed HD staking addresses.'}</p>
    {data && <>
      <p className="field-hint">Network: {data.network}. Import through Add wallet → {addresses ? 'Addresses' : 'Descriptor'}.</p>
      <TextArea mono readOnly rows={5} value={data.text} aria-label={addresses ? 'Watch addresses' : 'Watch descriptor'} />
    </>}
    {!data && !error && <p className="field-hint">Loading public data…</p>}
    {error && <p role="alert" className="field-hint field-hint--error">{error}</p>}
  </Modal>
}

const shortAddr = (a: string): string => (a.length > 16 ? `${a.slice(0, 10)}…${a.slice(-4)}` : a)

// All wallets. Switching is in the top-bar switcher; here you add watch-only wallets
// and rename/remove them. The seed wallet is listed but can't be removed (it holds
// the key that seals every wallet's data).
function AccountsCard() {
  const wallets = useWallets()
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<WalletInfo | null>(null)
  const [removing, setRemoving] = useState<WalletInfo | null>(null)
  const rows = useId()
  const addressId = (w: WalletInfo, i: number): string | undefined => (w.kind !== 'seed' && w.address !== undefined ? `${rows}-${String(i)}` : undefined)
  return (
    <SectionCard
      title="Accounts"
      action={
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          <PlusIcon size={14} />
          Add wallet
        </Button>
      }
    >
      <ul className="settings-list">
        {wallets.map((w, i) => (
          <li key={w.id} className="settings-item">
            <span className={w.kind === 'watch' ? 'account-icon account-icon--watch' : 'account-icon'}>
              {w.kind === 'watch' ? <EyeIcon size={18} /> : w.kind === 'key' ? <KeyIcon size={18} /> : <WalletIcon size={18} />}
            </span>
            <div className="settings-item-text">
              <div className="settings-item-name">{w.label}</div>
              {w.kind !== 'seed' && w.address !== undefined && <div id={addressId(w, i)} className="settings-item-detail">{shortAddr(w.address)}</div>}
            </div>
            {w.kind === 'watch' && (
              <Pill tone="watch" icon={<EyeIcon size={12} />}>
                Watch-only
              </Pill>
            )}
            {w.kind === 'key' && (
              <Pill tone="neutral" icon={<KeyIcon size={12} />}>
                Single key
              </Pill>
            )}
            {w.removable && (
              <>
                <button type="button" className="settings-icon-button" aria-label={`Rename wallet ${w.label}`} aria-describedby={addressId(w, i)} title="Rename" onClick={() => setRenaming(w)}>
                  <PencilIcon size={15} />
                </button>
                <button type="button" className="settings-icon-button settings-icon-button--danger" aria-label={`Remove wallet ${w.label}`} aria-describedby={addressId(w, i)} title="Remove" onClick={() => setRemoving(w)}>
                  <TrashIcon size={15} />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <AddWalletDialog open={adding} onClose={() => setAdding(false)} />
      <RenameWalletModal target={renaming} onClose={() => setRenaming(null)} />
      <RemoveWalletModal target={removing} onClose={() => setRemoving(null)} />
    </SectionCard>
  )
}

function RenameWalletModal({ target, onClose }: { target: WalletInfo | null; onClose: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = useFieldErrors({ name: name.trim() === '' ? 'Enter a name.' : null })
  const { reset } = check

  useEffect(() => {
    if (target === null) return
    setName(target.label)
    setError(null)
    reset()
  }, [target, reset])

  async function save(): Promise<void> {
    if (busy || target === null || !check.submit()) return
    setBusy(true)
    setError(null)
    try {
      setWallets(await wallet.renameWallet(target.id, name.trim()))
      onClose()
    } catch {
      setError('Could not rename this wallet. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const footer = (
    <>
      <Button variant="secondary" className="modal-action" disabled={busy} onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" className="modal-action" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </Button>
    </>
  )

  return (
    <Modal open={target !== null} busy={busy} onClose={onClose} onSubmit={() => void save()} error={error} title="Rename wallet" width={400} footer={footer}>
      <div className="form-fields">
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} aria-label="Wallet name" {...check.field('name')} />
      </div>
    </Modal>
  )
}

function RemoveWalletModal({ target, onClose }: { target: WalletInfo | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove(): Promise<void> {
    if (target === null) return
    setBusy(true)
    setError(null)
    try {
      const wasActive = target.active
      setWallets(await wallet.removeWallet(target.id))
      // Removing the active wallet reassigns it in main — reload chain data for the new one.
      if (wasActive) resetWalletData()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const footer = (
    <>
      <Button variant="secondary" style={{ flex: 1 }} disabled={busy} onClick={onClose}>
        Cancel
      </Button>
      <Button style={{ flex: 1 }} disabled={busy} onClick={() => void remove()}>
        {busy ? 'Removing…' : 'Remove'}
      </Button>
    </>
  )

  const title = target?.kind === 'seed' ? 'Remove wallet' : target?.kind === 'key' ? 'Remove key wallet' : 'Remove watch wallet'
  // Seed and key wallets hold signing material — deleting them without a backup
  // loses access to the funds, so both get the warning tone and wording.
  const holdsKeys = target?.kind === 'seed' || target?.kind === 'key'
  return (
    <Modal open={target !== null} busy={busy} onClose={onClose} error={error} title={title} width={420} footer={footer}>
      <div style={{ paddingBottom: 4 }}>
        <p style={{ margin: 0, fontSize: 13.5, color: holdsKeys ? 'var(--warning)' : 'var(--ink-700)', lineHeight: 1.5 }}>
          {target?.kind === 'seed'
            ? `“${target.label}” and its stored seed will be deleted from this device. Make sure you have its recovery phrase — it's the only way to restore it.`
            : target?.kind === 'key'
              ? `“${target.label}” and its stored private key will be deleted from this device. Make sure you have a backup of the key — your recovery phrase does NOT restore it.`
              : `“${target?.label ?? ''}” will be removed and its cached data deleted. It has no keys, so you can add it again from its source at any time.`}
        </p>
      </div>
    </Modal>
  )
}

type Dialog = { mode: 'add' } | { mode: 'edit'; contact: Contact }

function ContactsCard() {
  // The address book is shared state: Send reads it through the same cache.
  // Editing here must publish the new list, or Send keeps offering a contact
  // that no longer exists until the window is reloaded.
  // Add/edit/delete errors surface inside ContactDialog (onSubmit may throw);
  // the only error owned here is the cache's load failure.
  const { data: contacts, error: loadError } = useContacts()
  const setContacts = cacheSetContacts
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const addressHint = useAddressPlaceholder()
  const rows = useId()

  const list = contacts ?? []
  const editing = dialog?.mode === 'edit' ? dialog.contact : null

  return (
    <SectionCard
      title="Contacts"
      action={
        <Button variant="secondary" size="sm" onClick={() => setDialog({ mode: 'add' })}>
          <PlusIcon size={14} />
          Add contact
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="settings-empty">No contacts.</p>
      ) : (
        <ul className="settings-list">
          {list.map((c, i) => (
            <li key={c.address} className="settings-item">
              <span className="contact-initial" aria-hidden="true">
                {c.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="settings-item-text">
                <div className="settings-item-name">{c.name}</div>
                <div id={`${rows}-${String(i)}`} className="settings-item-detail settings-item-detail--clip">{c.address}</div>
              </div>
              <button type="button" className="settings-icon-button" aria-label={`Edit contact ${c.name}`} aria-describedby={`${rows}-${String(i)}`} title="Edit" onClick={() => setDialog({ mode: 'edit', contact: c })}>
                <PencilIcon size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {loadError !== undefined && (
        <div className="field-hint field-hint--error" style={{ padding: '0 18px 12px' }}>
          {loadError.message}
        </div>
      )}

      <ContactDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        addressPlaceholder={addressHint}
        title={editing !== null ? 'Edit contact' : 'Add contact'}
        initialName={editing?.name ?? ''}
        initialAddress={editing?.address ?? ''}
        onSubmit={async (name, address) => {
          // Contacts are keyed by address: addContact also renames an existing one.
          // A changed address is saved first, so a refused one leaves the old entry in place.
          const saved = await wallet.addContact(name, address)
          setContacts(editing !== null && editing.address !== address ? await wallet.removeContact(editing.address) : saved)
        }}
        onDelete={
          editing !== null
            ? async () => {
                setContacts(await wallet.removeContact(editing.address))
              }
            : undefined
        }
      />
    </SectionCard>
  )
}
