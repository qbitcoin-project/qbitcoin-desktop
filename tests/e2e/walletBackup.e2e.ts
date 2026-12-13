import { join } from 'node:path'
import { _electron as electron, expect, test, type Page } from '@playwright/test'
import { decodeBase58Check, encodeBase58Check, falcon512KeygenFromSeed, getPublicKey, schnorrGetPublicKey } from '@qbtc/crypto'
import { addressFromPubkey, encodeWif } from '../../src/main/crypto'
import { acceptPrivacy, focusApp, focusedWindow, freshUserData } from './privacyHelpers'
import type { BridgeApi } from '../../src/shared/bridge'
import type { WalletApi } from '../../src/shared/protocol'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })
const PASSWORD = 'backup-test-password'
const PRIMARY = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const SECOND = 'legal winner thank year wave sausage worth useful legal winner thank yellow'
interface Harness { delay: boolean; pending(): number; release(): void }

async function launch() {
  const app = await electron.launch({ args: [join(process.cwd(), 'tests/e2e/privacy-harness.cjs'), `--user-data-dir=${freshUserData()}`] })
  const page = await focusedWindow(app)
  await page.getByRole('button', { name: 'I already have a wallet' }).click()
  await acceptPrivacy(page)
  await page.getByLabel('Recovery phrase').fill(PRIMARY)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Restore wallet', exact: true }).click()
  await page.getByRole('button', { name: 'Open my wallet' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  return { app, page }
}
async function addSeed(page: Page, passphrase: string) {
  await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: 'Recovery phrase', exact: true }).click()
  await acceptPrivacy(dialog)
  await dialog.getByLabel('Wallet name').fill('Savings')
  await dialog.getByRole('textbox', { name: 'Recovery phrase' }).fill(SECOND)
  await dialog.getByLabel('BIP39 passphrase').fill(passphrase)
  await dialog.getByRole('button', { name: 'Add wallet', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.wallet-switch')).toContainText('Savings')
}
async function openReveal(page: Page, key = false, enter = false) {
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await expect(page.getByLabel('Wallet password', { exact: true })).toBeFocused()
  await page.getByLabel('Wallet password', { exact: true }).fill(PASSWORD)
  await focusApp(page)
  if (enter) await page.getByLabel('Wallet password', { exact: true }).press('Enter')
  else await page.getByRole('dialog').getByRole('button', { name: key ? 'Show private key' : 'Show recovery phrase', exact: true }).click()
}
async function wordsEqual(page: Page, phrase: string) {
  await expect(page.getByTestId('seed-word')).toHaveCount(12)
  // Boolean assertions keep recovery material out of failure reports.
  expect((await page.getByTestId('seed-word').allTextContents()).join(' ') === phrase).toBe(true)
}

for (const passphrase of ['  Café e\u0301 密碼  ', '   ']) {
  test(`selected seed backup preserves ${passphrase.trim() ? 'Unicode and surrounding spaces' : 'a whitespace-only passphrase'}`, async () => {
    const { app, page } = await launch()
    try {
      await addSeed(page, passphrase)
      await openReveal(page)
      await wordsEqual(page, SECOND)
      expect(await page.getByTestId('backup-secret').textContent() === passphrase).toBe(true)
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true })).toBeFocused()
      await page.getByRole('button', { name: 'Hide now', exact: true }).click()
      await expect(page.getByTestId('backup-secret')).toHaveCount(0)
      await expect(page.getByTestId('seed-word')).toHaveCount(0)
      await expect(page.getByLabel('Wallet password')).toHaveValue('')
      await expect(page.getByLabel('Wallet password')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.locator('.wallet-switch').click()
      await page.getByRole('menuitemradio', { name: 'Main wallet', exact: true }).click()
      await expect(page.locator('.wallet-switch')).toHaveText('Main wallet')
      await openReveal(page, false, true)
      await wordsEqual(page, PRIMARY)
      await expect(page.getByTestId('backup-secret')).toHaveCount(0)
    } finally { await app.close() }
  })
}

test('a missing backup password is reported in its field, and a wrong one returns focus there', async () => {
  const { app, page } = await launch()
  try {
    await page.getByRole('button', { name: 'Reveal', exact: true }).click()
    const dialog = page.getByRole('dialog')
    const password = dialog.getByLabel('Wallet password', { exact: true })
    const show = dialog.getByRole('button', { name: 'Show recovery phrase', exact: true })
    await expect(password).toBeFocused()
    await focusApp(page)
    await expect(show).toBeEnabled()
    await show.click()
    await expect(password).toHaveAccessibleDescription('Error: Enter your wallet password.')
    await expect(password).toBeFocused()
    await expect(page.getByTestId('seed-word')).toHaveCount(0)
    await password.fill('not-the-password')
    await expect(password).not.toHaveAttribute('aria-invalid', 'true')
    await focusApp(page)
    await show.click()
    await expect(dialog.getByRole('alert')).toHaveText('Incorrect password — try again.')
    await expect(password).toHaveValue('')
    await expect(password).toHaveAttribute('aria-invalid', 'true')
    await expect(password).toBeFocused()
    await expect(dialog.getByText('Enter your wallet password.')).toHaveCount(0)
    await password.fill(PASSWORD)
    await focusApp(page)
    await password.press('Enter')
    await wordsEqual(page, PRIMARY)
  } finally { await app.close() }
})

for (const algo of ['ecdsa', 'schnorr', 'falcon512'] as const) {
  test(`${algo} backup shows only its complete WIF and clears it on blur`, async () => {
    const { app, page } = await launch()
    let wif: string, address: string
    if (algo === 'falcon512') {
      const kp = await falcon512KeygenFromSeed(new Uint8Array(48).fill(7))
      const payload = new Uint8Array([...kp.privateKey, ...kp.publicKey])
      wif = encodeWif(payload, 'mainnet')
      address = addressFromPubkey(kp.publicKey, algo, 'mainnet')
      payload.fill(0); kp.privateKey.fill(0)
    } else {
      const scalar = new Uint8Array(32).fill(1)
      wif = encodeWif(scalar, 'mainnet')
      address = addressFromPubkey(algo === 'schnorr' ? schnorrGetPublicKey(scalar) : getPublicKey(scalar), algo, 'mainnet')
      scalar.fill(0)
    }
    try {
      await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('radio', { name: 'Private key', exact: true }).click()
      await acceptPrivacy(dialog)
      await dialog.getByRole('textbox', { name: 'Private key', exact: true }).fill(wif)
      // The field grows with a long Falcon key instead of staying a three-line box.
      if (algo === 'falcon512') expect(await dialog.getByRole('textbox', { name: 'Private key', exact: true }).evaluate((field) => field.getBoundingClientRect().height)).toBeGreaterThan(200)
      if (algo === 'schnorr') await dialog.getByRole('radio', { name: 'Schnorr', exact: true }).click()
      await expect(dialog.locator('code')).toHaveText(address)
      await dialog.getByRole('button', { name: 'Add wallet', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByText('Recovery phrase', { exact: true })).toHaveCount(0)
      await openReveal(page, true)
      const secret = page.getByTestId('backup-secret')
      await expect(secret).toBeVisible()
      expect(await secret.textContent() === wif).toBe(true)
      await expect(page.getByTestId('seed-word')).toHaveCount(0)
      await expect(dialog.getByText(`Address: ${address}`, { exact: true })).toBeVisible()
      await expect(dialog.getByText(`Algorithm: ${algo === 'falcon512' ? 'Falcon-512' : algo === 'schnorr' ? 'Schnorr' : 'ECDSA'}`, { exact: true })).toBeVisible()
      expect(await secret.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      expect(await secret.evaluate((node) => getComputedStyle(node).userSelect)).toBe('none')
      await app.evaluate(({ clipboard }) => clipboard.writeText('public-sentinel'))
      await secret.evaluate((node) => { const range = document.createRange(); range.selectNodeContents(node); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range) })
      await page.keyboard.press('ControlOrMeta+C')
      expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('public-sentinel')
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await expect(secret).toHaveCount(0)
      await expect(page.getByLabel('Wallet password')).toHaveValue('')
      expect(await page.evaluate((value) => document.documentElement.outerHTML.includes(value), wif)).toBe(false)
    } finally { await app.close() }
  })
}

test('a key pasted with a compression flag is imported and backed up without it', async () => {
  const { app, page } = await launch()
  const scalar = new Uint8Array(32).fill(1)
  const wif = encodeWif(scalar, 'mainnet')
  const address = addressFromPubkey(getPublicKey(scalar), 'ecdsa', 'mainnet')
  // The same key as Bitcoin wallet libraries export it: the 32 bytes plus 0x01.
  const flagged = encodeBase58Check(decodeBase58Check(wif, 1).version, Uint8Array.from([...scalar, 1]))
  scalar.fill(0)
  try {
    expect(flagged).not.toBe(wif)
    await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Private key', exact: true }).click()
    await acceptPrivacy(dialog)
    await dialog.getByRole('textbox', { name: 'Private key', exact: true }).fill(flagged)
    await expect(dialog.locator('code')).toHaveText(address)
    await dialog.getByRole('button', { name: 'Add wallet', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await openReveal(page, true)
    const secret = page.getByTestId('backup-secret')
    await expect(secret).toBeVisible()
    // Boolean assertions keep the key out of failure reports.
    expect(await secret.textContent() === wif).toBe(true)
    await expect(dialog.getByText(`Address: ${address}`, { exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('Enter in the private key field reads the key and adds the wallet', async () => {
  const { app, page } = await launch()
  const scalar = new Uint8Array(32).fill(5)
  const wif = encodeWif(scalar, 'mainnet')
  const address = addressFromPubkey(getPublicKey(scalar), 'ecdsa', 'mainnet')
  scalar.fill(0)
  try {
    await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Private key', exact: true }).click()
    await acceptPrivacy(dialog)
    const key = dialog.getByRole('textbox', { name: 'Private key', exact: true })
    // An empty field is named, and Enter adds no line break.
    await key.press('Enter')
    await expect(key).toHaveAccessibleDescription(/Error: Enter a private key\.$/)
    await expect(key).toHaveValue('')
    await key.fill(wif)
    // Enter does not wait for the address preview: the key is read on the press.
    await key.press('Enter')
    await expect(dialog).toHaveCount(0)
    await openReveal(page, true)
    await expect(dialog.getByText(`Address: ${address}`, { exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('an in-transit backup from another wallet cannot populate a new dialog', async () => {
  const { app, page } = await launch()
  try {
    await addSeed(page, '')
    await app.evaluate(() => { (globalThis as unknown as { privacyHarness: Harness }).privacyHarness.delay = true })
    await openReveal(page)
    await expect.poll(() => app.evaluate(() => (globalThis as unknown as { privacyHarness: Harness }).privacyHarness.pending())).toBe(1)
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
    await page.locator('.wallet-switch').click()
    await page.getByRole('menuitemradio', { name: 'Main wallet', exact: true }).click()
    await expect(page.locator('.wallet-switch')).toHaveText('Main wallet')
    await page.getByRole('button', { name: 'Reveal', exact: true }).click()
    await app.evaluate(() => { const h = (globalThis as unknown as { privacyHarness: Harness }).privacyHarness; h.delay = false; h.release() })
    // A subsequent IPC round trip flushes the already released response.
    await page.evaluate(() => (window as unknown as { wallet: BridgeApi<WalletApi> }).wallet.ping())
    await expect(page.getByTestId('seed-word')).toHaveCount(0)
    await expect(page.getByLabel('Wallet password')).toHaveValue('')
    await page.getByLabel('Wallet password').fill(PASSWORD)
    await focusApp(page)
    await page.getByRole('button', { name: 'Show recovery phrase', exact: true }).click()
    await expect.poll(async () => ({ words: await page.getByTestId('seed-word').count(), errors: await page.getByRole('alert').allTextContents(), checking: await page.getByRole('button', { name: 'Checking…', exact: true }).count() })).toEqual({ words: 12, errors: [], checking: 0 })
    await wordsEqual(page, PRIMARY)
  } finally { await app.close() }
})

test('watch address lists export fully and never offer a secret', async () => {
  const { app, page } = await launch()
  const scalar = new Uint8Array(32).fill(2)
  const addresses = [addressFromPubkey(getPublicKey(scalar), 'ecdsa', 'mainnet'), addressFromPubkey(schnorrGetPublicKey(scalar), 'schnorr', 'mainnet')]
  try {
    await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Watch-only', exact: true }).click()
    await dialog.getByRole('radio', { name: 'Addresses', exact: true }).click()
    await dialog.getByRole('textbox', { name: 'Addresses', exact: true }).fill(addresses.join('\n'))
    await dialog.getByRole('button', { name: 'Add wallet', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Reveal', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Watch addresses', exact: true })).toHaveValue(addresses.join('\n'))
    // Read-only data does not look like an input to fill in.
    expect(await page.getByRole('textbox', { name: 'Watch addresses', exact: true }).evaluate((field) => getComputedStyle(field).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    await focusApp(page)
    await page.getByRole('button', { name: 'Copy', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(addresses.join('\n'))
  } finally { scalar.fill(0); await app.close() }
})

test('a tall dialog stays inside the minimum-size window and scrolls its body', async () => {
  const { app, page } = await launch()
  const scalar = new Uint8Array(32).fill(3)
  try {
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(960, 640) })
    await expect.poll(() => page.evaluate(() => window.innerHeight)).toBeLessThanOrEqual(640)
    await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: 'Private key', exact: true }).click()
    await acceptPrivacy(dialog)
    await dialog.getByRole('textbox', { name: 'Private key', exact: true }).fill(encodeWif(scalar, 'mainnet'))
    await expect(dialog.locator('code')).toHaveText(addressFromPubkey(getPublicKey(scalar), 'ecdsa', 'mainnet'))
    // The title and actions stay reachable; only the body scrolls.
    await expect(dialog.locator('.modal-title')).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('button', { name: 'Add wallet', exact: true })).toBeInViewport({ ratio: 1 })
    expect(await dialog.locator('.modal-body').evaluate((body) => body.scrollHeight > body.clientHeight && getComputedStyle(body).overflowY === 'auto')).toBe(true)
  } finally { scalar.fill(0); await app.close() }
})
