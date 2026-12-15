import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { isMature } from '../../shared/maturity'
import type { DowngradeEpisodeIpcView, DowngradePlanView, UpgradeConvertRequest, UpgradePlanView, UpgradeStatusView } from '../../shared/protocol'
import { brand } from '../brand'
import { UpgradeConversionRow } from '../components/UpgradeConversionRow'
import { formatToken } from '../lib/format'
import { wallet } from '../lib/wallet'
import { validateAmount } from '../lib/amountValidation'
import { useFieldErrors } from '../lib/useFieldErrors'
import { assetLabelFor } from '../lib/brandLabels'
import { useAddressPlaceholder, useBuildNetwork, useCoins } from '../lib/walletData'
import { Alert, Button, CheckIcon, CopyIcon, CopyValue, ErrorMessage, Screen, SegmentedPanel, SegmentedTabs, TextField } from '../ui'
import './Convert.css'

// Convert: the source-chain → native upgrade flow.
// Deposit to your own staging address →
// the wallet detects funds → compose (full or partial) → track episodes.
// Mounted only when brand.upgrade is set AND main reports the flow enabled
// (seed wallet + brand consensus params); everything runs in main, this
// screen only renders views.

const SAT_DECIMALS = 8

/** Light client-side shape check for a source-chain address (main re-validates
 *  strictly on submit): legacy base58 or bech32 with the right network prefix. */
function btcAddrLooksValid(address: string, net: 'mainnet' | 'testnet' | null): boolean {
  const a = address.trim()
  if (a === '') return false
  return net === 'testnet'
    ? /^[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a) || /^tb1[02-9ac-hj-np-z]{8,87}$/i.test(a)
    : /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a) || /^bc1[02-9ac-hj-np-z]{8,87}$/i.test(a)
}

function fmtSat(sat: string): string {
  return formatToken(sat, SAT_DECIMALS)
}

/** Satoshi string → plain decimal string for an input value (no grouping). */
function fromSat(sat: string): string {
  const n = BigInt(sat)
  const whole = (n / 100_000_000n).toString()
  const frac = (n % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '')
  return frac === '' ? whole : `${whole}.${frac}`
}

type Stage = 'form' | 'review' | 'sending' | 'done'
type StatusLoad = 'pending' | 'ok' | 'failed' | 'retrying'

export function Convert() {
  const up = brand.upgrade
  // Everything below labels the source coin per the BUILD's network (tBTC
  // on testnet) so test coins are never presented as the real thing.
  const buildNet = useBuildNetwork()
  const src = up?.sourceCoinLabel[buildNet ?? 'mainnet'] ?? 'BTC'
  const nativeLabel = assetLabelFor(buildNet)
  const addressHint = useAddressPlaceholder()
  const [status, setStatus] = useState<UpgradeStatusView | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [load, setLoad] = useState<StatusLoad>('pending')
  // BTC-side sync state of the node: synced flag + headers/scanned heights.
  // null = unknown / not reported (old node, unreachable).
  const [copied, setCopied] = useState(false)

  // Compose state.
  const [convertAll, setConvertAll] = useState(true)
  const [amount, setAmount] = useState('')
  const [dest, setDest] = useState('')
  const [stage, setStage] = useState<Stage>('form')
  const [plan, setPlan] = useState<UpgradePlanView | null>(null)
  const [reviewedRequest, setReviewedRequest] = useState<UpgradeConvertRequest | null>(null)
  const [txid, setTxid] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Return-BTC state.
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnAddr, setReturnAddr] = useState('')
  const [returnResult, setReturnResult] = useState<string | null>(null)

  // Downgrade (native → source chain) state. The direction toggle renders only
  // when main reports the flow (brand DOWNGRADE params + a seed wallet).
  const [direction, setDirection] = useState<'up' | 'down'>('up')
  const [downEnabled, setDownEnabled] = useState(false)
  const [downEpisodes, setDownEpisodes] = useState<readonly DowngradeEpisodeIpcView[]>([])
  const [downAmount, setDownAmount] = useState('')
  const [downAddr, setDownAddr] = useState('')
  const [downStage, setDownStage] = useState<Stage>('form')
  const [downPlan, setDownPlan] = useState<DowngradePlanView | null>(null)
  const [downTxid, setDownTxid] = useState('')
  const [downError, setDownError] = useState<string | null>(null)
  const [downBusy, setDownBusy] = useState(false)
  const [reclaiming, setReclaiming] = useState<string | null>(null)

  const refresh = useCallback(() => {
    // "Not available on this wallet" is a normal state (key/watch wallets),
    // not an error banner: probe the capability first and only then fetch
    // the status, so real failures still surface.
    wallet
      .upgradeInfo()
      .then((info) => {
        if (!info.enabled) {
          setStatus(null)
          setAddress(null)
          setLoad('ok')
          return
        }
        wallet
          .upgradeAddress()
          .then(setAddress)
          .catch(() => {})
        return wallet
          .upgradeStatus()
          .then((s) => {
            setStatus(s)
            setAddress(s.stagingAddress)
            setLoad('ok')
          })
      })
      .catch(() => setLoad('failed'))
    wallet
      .downgradeStatus()
      .then(setDownEpisodes)
      .catch(() => {}) // disabled on this wallet/brand — the toggle stays hidden
  }, [])

  // Load status + prefill the destination with the wallet's own receive
  // address (classical ECDSA — the default receive type; PQ stays a
  // deliberate choice via Receive → Falcon-512).
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 30_000)
    wallet
      .getReceiveAddress()
      .then((a) => setDest((d) => (d === '' ? a : d)))
      .catch(() => {})
    wallet
      .downgradeInfo()
      .then((i) => setDownEnabled(i.enabled))
      .catch(() => {})
    return () => clearInterval(timer)
  }, [refresh])

  const review = async (): Promise<void> => {
    if (busy || !upFields.submit() || request === null) return
    setBusy(true)
    setError(null)
    try {
      setPlan(await wallet.upgradePlan(request))
      setReviewedRequest(request)
      setStage('review')
    } catch (e) {
      if (convertAll || !upFields.report(e, { amount: 'amount' })) setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (): Promise<void> => {
    // Submit the reviewed request even if a background refresh changed the
    // balance. Main rechecks the current UTXOs and reports a missing deposit.
    if (reviewedRequest === null) return
    setBusy(true)
    setError(null)
    setStage('sending')
    try {
      const res = await wallet.upgradeConvert(reviewedRequest, dest.trim())
      setTxid(res.txid)
      setStage('done')
      refresh()
    } catch (e) {
      if (upFields.report(e, convertAll ? { recipient: 'dest' } : { recipient: 'dest', amount: 'amount' })) setStage('form')
      else {
        setError((e as Error).message)
        setStage('review')
      }
    } finally {
      setBusy(false)
    }
  }

  const doReturn = async (): Promise<void> => {
    if (busy || !returnFields.submit()) return
    setBusy(true)
    setError(null)
    try {
      const res = await wallet.upgradeReturn(returnAddr.trim())
      setReturnResult(res.txid)
      refresh()
    } catch (e) {
      if (!returnFields.report(e, { address: 'address' })) setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const sourceAddressError = (value: string): string | null =>
    value.trim() === '' ? `Enter a ${src} address.` : btcAddrLooksValid(value, buildNet) ? null : `That does not look like a ${buildNet ?? 'mainnet'} ${src} address.`

  // What the downgrade can spend — the same "available" the Send screen
  // shows: mature, verified, unfrozen native coins (the fee still comes out of it).
  const { data: coinsData } = useCoins()
  const downAvailable = useMemo(
    () => (coinsData ?? []).filter((c) => !c.frozen && c.tokenId === undefined && isMature(c)).reduce((sum, c) => sum + BigInt(c.valueAtomic), 0n),
    [coinsData],
  )
  const downAmountCheck = validateAmount(downAmount, { available: coinsData === undefined ? null : downAvailable })
  const downFields = useFieldErrors({
    amount: downAmount.trim() === '' ? 'Enter an amount.' : downAmountCheck.error,
    address: sourceAddressError(downAddr),
  })
  const downAmountField = downFields.field('amount')

  const downReview = async (): Promise<void> => {
    if (downBusy || !downFields.submit() || downAmountCheck.atomic === null) return
    setDownBusy(true)
    setDownError(null)
    try {
      setDownPlan(await wallet.downgradePlan(downAmountCheck.atomic.toString()))
      setDownStage('review')
    } catch (e) {
      if (!downFields.report(e, { amount: 'amount' })) setDownError((e as Error).message)
    } finally {
      setDownBusy(false)
    }
  }

  const downConfirm = async (): Promise<void> => {
    if (downPlan === null) return
    setDownBusy(true)
    setDownError(null)
    setDownStage('sending')
    try {
      const res = await wallet.downgradeConvert(downPlan.amountAtomic, downAddr.trim())
      setDownTxid(res.txid)
      setDownStage('done')
      refresh()
    } catch (e) {
      if (downFields.report(e, { address: 'address', amount: 'amount' })) setDownStage('form')
      else {
        setDownError((e as Error).message)
        setDownStage('review')
      }
    } finally {
      setDownBusy(false)
    }
  }

  const doReclaim = async (freezeTxid: string): Promise<void> => {
    setReclaiming(freezeTxid)
    setDownError(null)
    try {
      await wallet.downgradeReclaim(freezeTxid)
      refresh()
    } catch (e) {
      setDownError((e as Error).message)
    } finally {
      setReclaiming(null)
    }
  }

  const retry = (): void => {
    if (load !== 'failed') return
    setLoad('retrying')
    refresh()
  }

  const copyAddress = (): void => {
    if (address === null) return
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const confirmedSat = status?.confirmedBalanceSat ?? '0'
  const pendingSat = status?.pendingBalanceSat ?? '0'
  const availableSat = (BigInt(confirmedSat) + BigInt(pendingSat)).toString()
  const hasFunds = BigInt(availableSat) > 0n
  const checking = load === 'pending'
  const failed = load === 'failed' || load === 'retrying'
  const balanceMissing = status === null && failed
  const failureText = status !== null
    ? `Couldn’t update your ${src} balance. Showing the last known balance.`
    : address !== null
      ? `Couldn’t check your ${src} balance. Your deposit address still works.`
      : `Couldn’t check your ${src} balance.`

  // Source-chain explorer link for the BUILD's network (a testnet profile
  // must never open a mainnet explorer). Hidden until the network is known.
  const explorerTxBase = buildNet !== null ? (up?.sourceExplorerTxUrl?.[buildNet] ?? null) : null

  // Consensus minimum, for the form hint and a pre-review gate.
  const [minSat, setMinSat] = useState<string | null>(null)
  useEffect(() => {
    wallet
      .upgradeInfo()
      .then((i) => setMinSat(i.minConvertValueSat ?? null))
      .catch(() => {})
  }, [])
  const amountCheck = validateAmount(convertAll ? fromSat(availableSat) : amount, {
    available: status === null ? null : BigInt(availableSat),
    minimum: minSat === null ? null : BigInt(minSat),
  })
  const amountInvalid = amountCheck.atomic === null || amountCheck.error !== null
  const request: UpgradeConvertRequest | null = amountInvalid || amountCheck.atomic === null
    ? null : convertAll ? { mode: 'all' } : { mode: 'amount', amountSat: amountCheck.atomic.toString() }
  const upFields = useFieldErrors({
    amount: convertAll ? null : amount.trim() === '' ? 'Enter an amount or use All.' : amountCheck.error,
    dest: dest.trim() === '' ? 'Enter a destination address.' : null,
  })
  const amountField = upFields.field('amount')
  // In All mode the field is locked, so a balance below the minimum is shown at once and holds the button.
  const allError = convertAll && hasFunds ? amountCheck.error : null
  const amountError = convertAll ? allError : amountField.error
  const showAmountError = amountError !== null
  const amountHintId = useId()
  // One hint line UNDER the amount row, so its appearance never moves the row
  // itself: the minimum in manual mode, the fee note in All mode.
  const amountHint = ((): string | null => {
    if (showAmountError) return null
    if (convertAll) return 'The network fee is subtracted from this amount at review.'
    return minSat !== null ? `Minimum ${fromSat(minSat)} ${src}` : null
  })()

  const returnFields = useFieldErrors({ address: sourceAddressError(returnAddr) })
  const returnField = returnFields.field('address')
  const returnHintId = useId()
  const submit = (run: () => Promise<void>) => (event: FormEvent): void => {
    event.preventDefault()
    void run()
  }
  const directionTabs = useId()

  return (
    <Screen center>
      <div style={{ maxWidth: 520, width: '100%', margin: '32px auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Both directions ship on this brand: BTC→native (upgrade) and
            native→BTC (downgrade). One toggle, two independent flows. */}
        {downEnabled && (
          <SegmentedTabs
            id={directionTabs}
            ariaLabel="Conversion direction"
            value={direction}
            onChange={(d) => setDirection(d)}
            options={[
              { value: 'up' as const, label: `${src} → ${nativeLabel}` },
              { value: 'down' as const, label: `${nativeLabel} → ${src}` },
            ]}
          />
        )}

        {direction === 'up' && (
          <SegmentedPanel tabs={downEnabled ? directionTabs : undefined} value="up">
        {/* Deposit */}
        <section className="convert-card">
          <h2 className="convert-card-title">1 · Deposit {src}</h2>
          <div className="convert-card-text">
            Send {src} to your personal staging address below — from any wallet or exchange, as an ordinary payment. The
            address is derived from your recovery phrase; the funds stay yours until you convert.
          </div>
          <div className="convert-deposit">
            {address !== null ? (
              <>
                {/* Same tile treatment as Receive: white field, border all round. */}
                <div className="convert-qr">
                  <QRCodeSVG value={address} size={96} />
                </div>
                <div className="convert-deposit-main">
                  <code className="convert-address">{address}</code>
                  <div className="convert-deposit-actions">
                    <Button variant="secondary" size="sm" onClick={copyAddress}>
                      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                      {copied ? 'Copied' : 'Copy address'}
                    </Button>
                  </div>
                </div>
              </>
            ) : failed ? (
              <div className="convert-deposit-note">Couldn’t load your deposit address.</div>
            ) : null}
          </div>
        </section>

        {/* Balance + compose */}
        <section className="convert-card">
          <div className="convert-balance">
            <h2 className="convert-card-title convert-balance-title">2 · Convert to {nativeLabel}</h2>
            {checking ? (
              <span className="convert-balance-note">Checking balance…</span>
            ) : (
              <span className="convert-balance-value">
                {balanceMissing ? '—' : fmtSat(availableSat)} {src}
              </span>
            )}
            {BigInt(pendingSat) > 0n && (
              <span className="convert-balance-pending">includes {fmtSat(pendingSat)} pending</span>
            )}
          </div>
          {failed && (
            <div className="convert-notice">
              <Alert variant="warning">
                <span className="convert-notice-body">
                  <span className="convert-notice-text">{failureText}</span>
                  <Button variant="secondary" size="sm" className="convert-notice-retry" aria-disabled={load === 'retrying'} onClick={retry}>
                    {load === 'retrying' ? 'Checking…' : 'Try again'}
                  </Button>
                </span>
              </Alert>
            </div>
          )}

          {stage === 'form' && (
            <form className="convert-form" noValidate onSubmit={submit(review)}>
              {/* The hint lives BELOW the row, not inside the field: a hint
                  inside would grow the field's column and shift the All button
                  (which aligns to the column's bottom) as the text appears and
                  disappears. */}
              <div>
                <div className="convert-field-row">
                  <div className="convert-field-main">
                    <TextField
                      ref={amountField.ref}
                      required={!convertAll}
                      autoComplete="off"
                      label={`Amount (${src})`}
                      mono
                      // "All" shows the balance it will spend (the network fee is
                      // subtracted at review, where the exact number is known).
                      value={convertAll ? (hasFunds ? fromSat(availableSat) : '') : amount}
                      disabled={convertAll}
                      inputMode="decimal"
                      onChange={(e) => { setAmount(e.target.value); setError(null) }}
                      onInput={amountField.onInput}
                      onBlur={amountField.onBlur}
                      placeholder={convertAll ? 'Entire balance (minus network fee)' : '0.0'}
                      aria-label={`Amount in ${src}`}
                      aria-describedby={showAmountError || amountHint !== null ? amountHintId : undefined}
                      state={showAmountError ? 'error' : 'default'}
                    />
                  </div>
                  <Button variant={convertAll ? 'primary' : 'secondary'} className="convert-field-action" onClick={() => {
                    setConvertAll((v) => !v)
                    upFields.clear('amount')
                    setError(null)
                  }}>
                    {convertAll ? 'All ✓' : 'All'}
                  </Button>
                </div>
                {amountError !== null
                  ? <div id={amountHintId} className="field-error"><ErrorMessage text={amountError} /></div>
                  : amountHint !== null && <div id={amountHintId} className="field-hint">{amountHint}</div>}
              </div>
              <TextField
                required
                label={`Receive to (${brand.assetName} address)`}
                mono
                value={dest}
                onChange={(e) => { setDest(e.target.value); setError(null) }}
                placeholder={addressHint}
                aria-label="Destination address"
                {...upFields.field('dest')}
              />
              <Alert variant="note">
                <span>
                  You’ll receive {nativeLabel} at the protocol rate at credit time, minus a ≈1% protocol fee, in about
                  3–4 hours.
                </span>
              </Alert>
              {error !== null && <div role="alert" className="field-hint field-hint--error">{error}</div>}
              <Button type="submit" size="cta" disabled={busy || !hasFunds || allError !== null}>
                {busy ? 'Preparing…' : hasFunds ? 'Review conversion' : checking ? 'Checking balance…' : balanceMissing ? 'Balance unavailable' : `Waiting for ${src} deposit…`}
              </Button>
            </form>
          )}

          {stage === 'review' && plan !== null && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div style={{ background: 'var(--well)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                <Row label="Converting" value={`${fmtSat(plan.sendValueSat)} ${src}`} strong />
                <Row label="Network fee" value={`${fmtSat(plan.feeSat)} ${src}${plan.foldedChange ? ' (includes sub-dust remainder)' : ''}`} />
                {BigInt(plan.changeValueSat) > 0n && <Row label="Stays on staging" value={`${fmtSat(plan.changeValueSat)} ${src} → next address`} />}
                <Row label="Credited to" value={dest.trim()} mono />
              </div>
              {error !== null && <div role="alert" className="field-hint field-hint--error">{error}</div>}
              <div style={{ display: 'flex', gap: 10 }}>
                <Button variant="secondary" size="cta" style={{ width: 120, flex: 'none' }} disabled={busy} onClick={() => setStage('form')}>
                  Back
                </Button>
                <Button size="cta" style={{ flex: 1 }} disabled={busy} onClick={() => void confirm()}>
                  Convert now
                </Button>
              </div>
            </div>
          )}

          {stage === 'sending' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '28px 0 12px' }}>
              <span className="spinner" />
              <div style={{ marginTop: 12, fontSize: 13, color: 'var(--ink-500)' }}>Signing and broadcasting to the {src} network…</div>
            </div>
          )}

          {stage === 'done' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontSize: 14, fontWeight: 600 }}>
                <CheckIcon size={18} /> Conversion transaction sent
              </div>
              <CopyValue
                text={txid}
                style={{ display: 'block', padding: '8px 10px', borderRadius: 8, background: 'var(--well)', border: '1px solid var(--border)', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-900)', wordBreak: 'break-all' }}
              />
              <div style={{ fontSize: 12.5, color: 'var(--ink-500)', lineHeight: 1.5 }}>
                {nativeLabel} will appear on your address after the {src} transaction has 6 confirmations plus a
                ~2 hour protocol delay (typically ~3 hours in total). Track it below. The deposit address in step 1 is
                already up to date for your next conversion.
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setStage('form')
                  setPlan(null)
                  setTxid('')
                }}
              >
                Start another conversion
              </Button>
            </div>
          )}
        </section>

        {/* Episodes */}
        <section className="convert-list" aria-busy={checking ? 'true' : undefined}>
          <h2 className="convert-card-title convert-list-title">3 · Conversions</h2>
          {status === null || status.episodes.length === 0 ? (
            <div className="convert-list-note">
              {checking ? 'Loading conversions…' : balanceMissing ? 'Couldn’t load your conversions.' : 'No conversions from this wallet yet.'}
            </div>
          ) : (
            status.episodes.map((e) => (
              <UpgradeConversionRow key={e.txid} episode={e} sourceLabel={src} nativeLabel={nativeLabel} sourceExplorer={explorerTxBase} />
            ))
          )}
        </section>

        {/* Return */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!returnOpen ? (
            <button
              type="button"
              onClick={() => setReturnOpen(true)}
              style={{ alignSelf: 'flex-start', padding: 0, border: 'none', background: 'transparent', color: 'var(--ink-500)', fontSize: 12.5, cursor: 'pointer', textDecoration: 'underline' }}
            >
              Changed your mind? Return {src} to another address
            </button>
          ) : returnResult !== null ? (
            <div style={{ fontSize: 12.5, color: 'var(--success)' }}>
              Returned — txid <CopyValue text={returnResult} style={{ fontFamily: 'var(--mono)' }} />
            </div>
          ) : (
            <form noValidate onSubmit={submit(doReturn)}>
              <div className="convert-field-row">
                <div className="convert-field-main">
                  <TextField
                    ref={returnField.ref}
                    required
                    label={`Return all ${src} to`}
                    mono
                    value={returnAddr}
                    onChange={(e) => { setReturnAddr(e.target.value); setError(null) }}
                    onInput={returnField.onInput}
                    onBlur={returnField.onBlur}
                    placeholder={`${src} address`}
                    aria-label="Return address"
                    aria-describedby={returnField.error !== null ? returnHintId : undefined}
                    state={returnField.error !== null ? 'error' : 'default'}
                  />
                </div>
                <Button type="submit" variant="secondary" className="convert-field-action" disabled={busy}>
                  Return
                </Button>
              </div>
              {/* Under the row, so its appearance never moves the button off the field. */}
              {returnField.error !== null && <div id={returnHintId} className="field-error"><ErrorMessage text={returnField.error} /></div>}
            </form>
          )}
        </section>
          </SegmentedPanel>
        )}

        {direction === 'down' && (
          <SegmentedPanel tabs={directionTabs} value="down">
            {/* Compose the downgrade: amount + destination, then a review with
                the estimated payout. The estimate is honest about being one —
                the node fixes the real rate when the conversion confirms. */}
            <section className="convert-card">
              <div className="convert-balance">
                <h2 className="convert-card-title convert-balance-title">1 · Convert {nativeLabel} to {src}</h2>
                <span className="convert-balance-value">
                  {fmtSat(downAvailable.toString())} {nativeLabel}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--ink-500)' }}>available</span>
              </div>

              {downStage === 'form' && (
                <form className="convert-form" noValidate onSubmit={submit(downReview)}>
                  <TextField
                    required
                    autoComplete="off"
                    label={`Amount (${nativeLabel})`}
                    mono
                    value={downAmount}
                    inputMode="decimal"
                    onChange={(e) => { setDownAmount(e.target.value); setDownError(null) }}
                    placeholder="0.0"
                    aria-label={`Amount in ${nativeLabel}`}
                    hint={downAmountField.error === null && downAvailable > 0n ? `Up to ${fmtSat(downAvailable.toString())} ${nativeLabel} spendable (the network fee comes out of it).` : undefined}
                    {...downAmountField}
                  />
                  <TextField
                    required
                    label={`Receive to (${src} address)`}
                    mono
                    value={downAddr}
                    onChange={(e) => { setDownAddr(e.target.value); setDownError(null) }}
                    placeholder={`${src} address`}
                    aria-label="BTC destination address"
                    {...downFields.field('address')}
                  />
                  {downError !== null && <div role="alert" className="field-hint field-hint--error">{downError}</div>}
                  <Button type="submit" disabled={downBusy || coinsData === undefined}>
                    {downBusy ? 'Preparing…' : 'Review'}
                  </Button>
                </form>
              )}

              {downStage === 'review' && downPlan !== null && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                  <Row label="Converting" value={`${fmtSat(downPlan.amountAtomic)} ${nativeLabel}`} mono />
                  <Row label="To" value={downAddr.trim()} mono />
                  <Row label="Network fee" value={`${fmtSat(downPlan.feeAtomic)} ${nativeLabel}`} mono />
                  <Row label="You receive" value={`≈ ${fmtSat(downPlan.estimatedBtcSat)} ${src}`} mono strong />
                  <div style={{ fontSize: 12, color: 'var(--ink-500)', lineHeight: 1.5 }}>
                    The estimate is after the 1% conversion-service fee; the exact rate is fixed on chain when the
                    service picks the conversion up. If nothing picks it up within 48 hours, you can reclaim the
                    {' '}{nativeLabel} below.
                  </div>
                  <Alert variant="note">
                    Once the service picks it up, this conversion can’t be cancelled.
                  </Alert>
                  {downError !== null && <div role="alert" className="field-hint field-hint--error">{downError}</div>}
                  <div style={{ display: 'flex', gap: 10 }}>
                    <Button variant="secondary" style={{ flex: 1 }} disabled={downBusy} onClick={() => setDownStage('form')}>
                      Back
                    </Button>
                    <Button style={{ flex: 1 }} disabled={downBusy} onClick={() => void downConfirm()}>
                      Convert
                    </Button>
                  </div>
                </div>
              )}

              {downStage === 'sending' && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '28px 0 12px' }}>
                  <span className="spinner" aria-label="Sending" />
                  <div style={{ marginTop: 12, fontSize: 13, color: 'var(--ink-500)' }}>Signing and broadcasting…</div>
                </div>
              )}

              {downStage === 'done' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontSize: 14, fontWeight: 600 }}>
                    <CheckIcon size={16} />
                    Conversion started
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-500)', lineHeight: 1.5 }}>
                    The {nativeLabel} is frozen for the conversion service. The {src} payout appears in the list below
                    once the service commits to it.
                  </div>
                  <CopyValue
                    text={downTxid}
                    style={{ display: 'block', padding: '8px 10px', borderRadius: 8, background: 'var(--well)', border: '1px solid var(--border)', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-900)', wordBreak: 'break-all' }}
                  />
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDownStage('form')
                      setDownAmount('')
                      setDownPlan(null)
                    }}
                  >
                    New conversion
                  </Button>
                </div>
              )}
            </section>

            {/* Downgrade episodes */}
            <section className="convert-list">
              <h2 className="convert-card-title convert-list-title">2 · Conversions to {src}</h2>
              {downEpisodes.length === 0 ? (
                <div className="convert-list-note">No conversions to {src} from this wallet yet.</div>
              ) : (
                downEpisodes.map((e) => (
                  <div key={e.freezeTxid} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px', borderTop: '1px solid var(--border)' }}>
                    <span style={{ width: 7, height: 7, flex: 'none', borderRadius: '50%', background: DOWN_STATE_COLOR[e.state] }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums', color: 'var(--ink-900)' }}>
                        {fmtSat(e.valueAtomic)} {nativeLabel}
                        {e.btcAddress !== undefined && (
                          <span style={{ fontWeight: 400, color: 'var(--ink-500)' }}> → {e.btcAddress.slice(0, 10)}…</span>
                        )}
                      </div>
                      <CopyValue
                        text={e.freezeTxid}
                        style={{ display: 'block', fontSize: 11, color: 'var(--ink-500)', fontFamily: 'var(--mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                      />
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-500)', flex: 'none' }}>{downStateText(e)}</span>
                    {e.state === 'reclaimable' && (
                      <Button variant="secondary" size="sm" disabled={reclaiming !== null} onClick={() => void doReclaim(e.freezeTxid)}>
                        {reclaiming === e.freezeTxid ? 'Reclaiming…' : 'Reclaim'}
                      </Button>
                    )}
                    {e.btcTxid !== undefined && explorerTxBase !== null && (
                      <button
                        type="button"
                        className="content-refresh"
                        style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                        onClick={() => window.open(`${explorerTxBase}${e.btcTxid ?? ''}`, '_blank', 'noopener')}
                      >
                        {src} tx
                      </button>
                    )}
                  </div>
                ))
              )}
              {downError !== null && direction === 'down' && (
                <div role={downStage === 'form' || downStage === 'review' ? undefined : 'alert'} className="field-hint field-hint--error" style={{ padding: '0 20px 14px' }}>{downError}</div>
              )}
            </section>
          </SegmentedPanel>
        )}
      </div>
    </Screen>
  )
}

// Episode-state presentation: a dot colour and a short line. "Reclaimable"
// is the only state that needs the user; everything else is just waiting.
const DOWN_STATE_COLOR: Record<DowngradeEpisodeIpcView['state'], string> = {
  frozen: 'var(--warning)',
  converting: 'var(--warning)',
  paid: 'var(--success)',
  reclaimable: 'var(--danger)',
  reclaimed: 'var(--ink-300)',
}

function downStateText(e: DowngradeEpisodeIpcView): string {
  switch (e.state) {
    case 'frozen': {
      const eta = e.reclaimableAt !== undefined ? Math.max(0, Math.ceil((e.reclaimableAt - Date.now() / 1000) / 3600)) : null
      return eta !== null ? `waiting for the service · reclaim in ${String(eta)}h` : 'waiting for the service'
    }
    case 'converting':
      return 'converting…'
    case 'paid':
      return 'paid'
    case 'reclaimable':
      return 'stalled'
    case 'reclaimed':
      return 'reclaimed'
  }
}

function Row({ label, value, mono = false, strong = false }: { label: string; value: string; mono?: boolean; strong?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <span style={{ flex: 'none', width: 130, color: 'var(--ink-500)' }}>{label}</span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          textAlign: 'right',
          color: 'var(--ink-900)',
          fontWeight: strong ? 600 : 500,
          fontFamily: mono ? 'var(--mono)' : undefined,
          wordBreak: mono ? 'break-all' : undefined,
        }}
      >
        {value}
      </span>
    </div>
  )
}
