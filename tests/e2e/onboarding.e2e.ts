import { acceptPrivacy, captureProtected, captureReleaseVisible, focusedWindow, freshUserData } from './privacyHelpers'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

// The built main entry. `pnpm test:e2e` builds first, so out/ is current.
const MAIN = join(process.cwd(), 'out', 'main', 'index.js')
const PASSWORD = 'correct-horse-battery-staple'
// A standard BIP-39 test vector — valid words and checksum.
const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

// Launch a fresh instance with an isolated, throwaway user-data directory so each
// test starts at onboarding (no vault on disk yet). Electron honours --user-data-dir.
async function launchFresh(): Promise<{ app: ElectronApplication; page: Page }> {
  const userData = freshUserData()
  const app = await electron.launch({ args: [MAIN, `--user-data-dir=${userData}`] })
  const page = await focusedWindow(app)
  return { app, page }
}

test('create a wallet, confirm the phrase, then lock and unlock', async () => {
  const { app, page } = await launchFresh()
  try {
    const releaseVisible = await captureReleaseVisible(app)
    await page.getByRole('button', { name: 'Create a new wallet' }).click()

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    // A mismatch shows only after the field is left, and is tied to that field.
    const confirmPassword = page.getByLabel('Confirm password', { exact: true })
    await confirmPassword.fill(`${PASSWORD}-typo`)
    await expect(page.getByText("Passwords don't match.")).toHaveCount(0)
    await confirmPassword.blur()
    await expect(confirmPassword).toHaveAttribute('aria-invalid', 'true')
    await expect(confirmPassword).toHaveAccessibleDescription("Error: Passwords don't match.")
    await confirmPassword.fill(PASSWORD)
    await expect(confirmPassword).not.toHaveAttribute('aria-invalid')
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page.getByTestId('seed-word')).toHaveCount(0)
    await expect(page.getByTestId('seed-placeholder')).toHaveCount(12)
    await acceptPrivacy(page)
    await expect(page.getByTestId('seed-word')).toHaveCount(12)
    const words = await page.getByTestId('seed-word').allTextContents()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(page.getByTestId('seed-word')).toHaveCount(0)
    await acceptPrivacy(page)
    await expect(page.getByTestId('seed-word')).toHaveCount(12)
    expect(await page.getByTestId('seed-word').allTextContents()).toEqual(words)

    await page.getByRole('checkbox', { name: "I've saved these words somewhere safe" }).check()
    await page.getByRole('button', { name: "I've written it down" }).click()

    // The quiz shows no secret: no gate, no countdown, and the window stays capturable.
    await expect(page.getByRole('heading', { name: 'Confirm your phrase' })).toBeVisible()
    await expect(page.getByTestId('privacy-continue')).toHaveCount(0)
    await expect(page.getByRole('timer')).toHaveCount(0)
    if (releaseVisible) await expect.poll(() => captureProtected(app)).not.toBe(true)

    // Fill each quizzed word using the index encoded in its aria-label ("Word N").
    const fields = page.locator('input[aria-label^="Word "]')
    await expect(fields).toHaveCount(3)
    // A wrong word is flagged only after the field is left, with text as well as color.
    const first = fields.first()
    await first.fill('zzzz')
    await expect(first).not.toHaveAttribute('aria-invalid')
    await first.blur()
    await expect(first).toHaveAttribute('aria-invalid', 'true')
    await expect(first).toHaveAccessibleDescription(/^Error: That's not word #\d+ of your phrase\.$/)
    for (let i = 0; i < (await fields.count()); i++) {
      const field = fields.nth(i)
      const aria = (await field.getAttribute('aria-label')) ?? ''
      const n = Number(aria.replace('Word ', ''))
      await field.fill(words[n - 1])
    }
    await expect(first).not.toHaveAttribute('aria-invalid')
    await expect(first).toHaveAccessibleDescription('Matches')
    // Leaving the window to look at the written backup keeps the typed words.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(fields).toHaveCount(3)
    await page.getByRole('button', { name: 'Confirm' }).click()

    await expect(page.getByRole('heading', { name: "You're all set" })).toBeVisible()
    await page.getByRole('button', { name: 'Open my wallet' }).click()
    await expect(page.getByRole('button', { name: 'Lock wallet', exact: true })).toBeVisible()

    // Lock; a wrong password marks the field invalid and describes why; then unlock.
    await page.getByRole('button', { name: 'Lock wallet' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    const unlockPassword = page.getByLabel('Password', { exact: true })
    await unlockPassword.fill('not-the-password')
    await page.getByRole('button', { name: 'Unlock' }).click()
    await expect(unlockPassword).toHaveAttribute('aria-invalid', 'true')
    await expect(unlockPassword).toHaveAccessibleDescription('Incorrect password — try again.')
    await unlockPassword.fill(PASSWORD)
    await page.getByRole('button', { name: 'Unlock' }).click()
    await expect(page.getByRole('button', { name: 'Lock wallet', exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})

test('fields keep a visible focus indicator, also in forced colors', async () => {
  const { app, page } = await launchFresh()
  try {
    await page.getByRole('button', { name: 'I already have a wallet' }).click()
    await acceptPrivacy(page)
    await page.getByLabel('Recovery phrase').fill(PHRASE)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Restore wallet' }).click()
    await page.getByRole('button', { name: 'Open my wallet' }).click()
    // Native parts follow the default dark theme.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')

    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Send', exact: true }).click()
    const amount = page.getByLabel(/^Amount in /)
    const recipient = page.getByLabel('Recipient address')
    // The amount's wrapper draws the ring its borderless input cannot.
    await amount.focus()
    expect(await amount.evaluate((input) => getComputedStyle(input.parentElement!).boxShadow)).not.toBe('none')
    // Forced colors drop shadows, so fields fall back to a solid outline.
    await page.emulateMedia({ forcedColors: 'active' })
    await recipient.focus()
    expect(await recipient.evaluate((input) => { const style = getComputedStyle(input); return style.outlineStyle === 'solid' && style.outlineWidth === '2px' })).toBe(true)
    await amount.focus()
    expect(await amount.evaluate((input) => getComputedStyle(input.parentElement!).outlineStyle)).toBe('solid')
  } finally {
    await app.close()
  }
})

test('creating a wallet names each missing field and keeps its buttons active', async () => {
  const { app, page } = await launchFresh()
  try {
    await page.getByRole('button', { name: 'Create a new wallet' }).click()
    const password = page.getByLabel('Password', { exact: true })
    const confirmPassword = page.getByLabel('Confirm password', { exact: true })
    const next = page.getByRole('button', { name: 'Continue', exact: true })
    await expect(next).toBeEnabled()
    await next.click()
    await expect(password).toBeFocused()
    await expect(password).toHaveAccessibleDescription('Error: Enter a password.')
    await expect(confirmPassword).toHaveAccessibleDescription('Error: Enter the password again.')
    await password.fill('short')
    await expect(password).not.toHaveAttribute('aria-invalid')
    await password.press('Enter')
    await expect(password).toHaveAccessibleDescription('Error: Use at least 8 characters.')
    await password.fill(PASSWORD)
    await confirmPassword.fill(PASSWORD)
    await confirmPassword.press('Enter')

    await acceptPrivacy(page)
    await expect(page.getByTestId('seed-word')).toHaveCount(12)
    const words = await page.getByTestId('seed-word').allTextContents()
    const saved = page.getByRole('checkbox', { name: "I've saved these words somewhere safe" })
    const written = page.getByRole('button', { name: "I've written it down" })
    await expect(written).toBeEnabled()
    await written.click()
    await expect(saved).toBeFocused()
    await expect(saved).toHaveAccessibleDescription('Error: Confirm that you saved the words.')
    await expect(page.getByRole('heading', { name: 'Confirm your phrase' })).toHaveCount(0)
    await saved.check()
    await expect(saved).not.toHaveAttribute('aria-invalid')
    await written.click()

    const fields = page.locator('input[aria-label^="Word "]')
    await expect(fields).toHaveCount(3)
    const confirm = page.getByRole('button', { name: 'Confirm', exact: true })
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect(fields.first()).toBeFocused()
    for (let i = 0; i < 3; i++) await expect(fields.nth(i)).toHaveAccessibleDescription(/^Error: Enter word #\d+\.$/)
    for (let i = 0; i < 3; i++) {
      const field = fields.nth(i)
      const n = Number(((await field.getAttribute('aria-label')) ?? '').replace('Word ', ''))
      await field.fill(i === 2 ? 'zzzz' : words[n - 1])
    }
    await fields.nth(2).press('Enter')
    await expect(fields.nth(2)).toBeFocused()
    await expect(fields.nth(2)).toHaveAccessibleDescription(/^Error: That's not word #\d+ of your phrase\.$/)
    const last = Number(((await fields.nth(2).getAttribute('aria-label')) ?? '').replace('Word ', ''))
    await fields.nth(2).fill(words[last - 1])
    await fields.nth(2).press('Enter')
    await expect(page.getByRole('heading', { name: "You're all set" })).toBeVisible()
  } finally {
    await app.close()
  }
})

test('importing reports an empty or invalid phrase under the field when Continue is pressed', async () => {
  const { app, page } = await launchFresh()
  try {
    await page.getByRole('button', { name: 'I already have a wallet' }).click()
    await acceptPrivacy(page)
    const phrase = page.getByLabel('Recovery phrase')
    const next = page.getByRole('button', { name: 'Continue', exact: true })
    await expect(next).toBeEnabled()
    await next.click()
    await expect(phrase).toBeFocused()
    await expect(phrase).toHaveAccessibleDescription('Error: Enter your recovery phrase.')
    await phrase.fill('abandon abandon abandon')
    await expect(phrase).not.toHaveAttribute('aria-invalid')
    await next.click()
    await expect(phrase).toBeFocused()
    await expect(phrase).toHaveAccessibleDescription('Error: That is not a valid 12-word recovery phrase.')
    await expect(page.getByRole('heading', { name: 'Set a password' })).toHaveCount(0)
    await phrase.fill(PHRASE)
    await next.click()
    await expect(page.getByRole('heading', { name: 'Set a password' })).toBeVisible()
  } finally {
    await app.close()
  }
})

test('import an existing recovery phrase', async () => {
  const { app, page } = await launchFresh()
  try {
    await page.getByRole('button', { name: 'I already have a wallet' }).click()
    await acceptPrivacy(page)
    await page.getByLabel('Recovery phrase').fill(PHRASE)
    await page.getByRole('button', { name: 'Continue' }).click()

    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Restore wallet' }).click()

    await expect(page.getByRole('heading', { name: "You're all set" })).toBeVisible()
    await page.getByRole('button', { name: 'Open my wallet' }).click()
    await expect(page.getByRole('button', { name: 'Lock wallet', exact: true })).toBeVisible()

    // The real main process names the field of a typed value it refuses, before it needs a node.
    type Reply = { ok: boolean; error?: { name: string; message: string; field?: string } }
    const ask = (method: string, ...args: unknown[]) => page.evaluate(([name, values]) =>
      (window as unknown as { wallet: Record<string, (...a: unknown[]) => Promise<Reply>> }).wallet[name as string]!(...values as unknown[]), [method, args] as const)
    const refusedRecipient = { ok: false, error: { name: 'FieldInputError', message: 'That is not a valid address.', field: 'recipient' } }
    expect(await ask('buildSend', 'not-an-address', '1000')).toEqual(refusedRecipient)
    expect(await ask('buildTokenSend', 'aa'.repeat(32), 'not-an-address', '1')).toEqual(refusedRecipient)
    expect(await ask('addContact', 'Alice', 'not-an-address')).toEqual({ ok: false, error: { name: 'FieldInputError', message: 'That does not look like a valid address.', field: 'address' } })
    expect(await ask('addContact', ' ', 'not-an-address')).toEqual({ ok: false, error: { name: 'FieldInputError', message: 'Contact name is required.', field: 'name' } })
    const refusedField = (field: string, message: string) => ({ ok: false, error: { name: 'FieldInputError', message, field } })
    expect(await ask('addWatchWallet', 'Watch', { kind: 'xpub', xpub: 'not-an-xpub' })).toEqual(refusedField('source', 'That does not look like a valid account xpub.'))
    expect(await ask('addWatchWallet', 'Watch', { kind: 'addresses', addresses: [] })).toEqual(refusedField('source', 'Provide at least one address to watch.'))
    expect(await ask('addCustomNode', 'ftp://node.example')).toEqual(refusedField('url', 'Node URL must start with https:// or http://.'))
    expect(await ask('setOwnNode', 'https://node.example/?a=1')).toEqual(refusedField('url', 'A node URL must be a plain base URL — remove the query string / fragment.'))
    expect(await ask('addSeedWallet', 'Seed', 'not a recovery phrase')).toEqual(refusedField('phrase', 'That recovery phrase is not valid.'))
    expect(await ask('addKeyWallet', 'Key', 'not-a-key')).toEqual(refusedField('key', 'Not a valid WIF string: invalid Base58 or checksum.'))
  } finally {
    await app.close()
  }
})

test('forgot password — restore from the recovery phrase with a new password', async () => {
  const { app, page } = await launchFresh()
  try {
    // Set up a wallet from a known phrase.
    await page.getByRole('button', { name: 'I already have a wallet' }).click()
    await acceptPrivacy(page)
    await page.getByLabel('Recovery phrase').fill(PHRASE)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Restore wallet' }).click()
    await page.getByRole('button', { name: 'Open my wallet' }).click()
    await expect(page.getByRole('button', { name: 'Lock wallet', exact: true })).toBeVisible()

    // Lock, then recover via the recovery phrase + a NEW password (forgot the old one).
    await page.getByRole('button', { name: 'Lock wallet' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    // An empty password is named under the field, and Unlock stays active.
    const unlock = page.getByRole('button', { name: 'Unlock', exact: true })
    await expect(unlock).toBeEnabled()
    await unlock.click()
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
    await expect(page.getByLabel('Password', { exact: true })).toHaveAccessibleDescription('Error: Enter your password.')
    await page.getByRole('button', { name: 'Forgot password? Restore from recovery phrase' }).click()
    await expect(page.getByRole('heading', { name: 'Restore wallet' })).toBeVisible()
    await acceptPrivacy(page)
    const restore = page.getByRole('button', { name: 'Restore wallet' })
    await expect(restore).toBeEnabled()
    await restore.click()
    await expect(page.getByLabel('Recovery phrase')).toBeFocused()
    await expect(page.getByLabel('Recovery phrase')).toHaveAccessibleDescription('Error: Enter your recovery phrase.')
    await expect(page.getByLabel('New password', { exact: true })).toHaveAccessibleDescription('Error: Enter a password.')
    await expect(page.getByLabel('Confirm password', { exact: true })).toHaveAccessibleDescription('Error: Enter the password again.')
    await page.getByLabel('Recovery phrase').fill(PHRASE)
    const NEW_PASSWORD = 'a-brand-new-password'
    await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
    await page.getByLabel('Confirm password', { exact: true }).fill(NEW_PASSWORD)
    await page.getByRole('button', { name: 'Restore wallet' }).click()
    await expect(page.getByText('Wallet restored. Enter your new password to unlock.')).toBeVisible()
    await page.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD)
    await page.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Lock wallet', exact: true })).toBeVisible()
  } finally {
    await app.close()
  }
})
