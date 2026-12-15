import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

const calls = (page: Page, method: string) => page.evaluate((name) => (window as unknown as { walletUiTest: { calls: { method: string }[] } }).walletUiTest.calls.filter((c) => c.method === name).length, method)
const release = (page: Page, name: 'releaseScan' | 'releaseBuild') => page.evaluate((key) => (window as unknown as { walletUiTest: Record<string, () => void> }).walletUiTest[key]!(), name)
// A control that stays disabled for a frame loses focus to the page.
const focusLost = (page: Page) => expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)

async function enterKey(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Send from a key', exact: true })
  await dialog.getByRole('button', { name: 'Enter private key', exact: true }).click()
  const key = dialog.getByLabel('Private key', { exact: true })
  await expect(key).toBeFocused()
  await key.fill('synthetic-fixture-key')
  await expect(dialog.getByText('synthetic-delegate-public-hash', { exact: true })).toBeVisible()
  return { dialog, key }
}

test('Enter moves a key send through its steps and each step takes focus', async () => {
  const { app, page } = await launchWalletUi('sweep=1')
  try {
    await expect(page.getByRole('button', { name: 'Enter private key', exact: true })).toBeFocused()
    const { dialog, key } = await enterKey(page)
    // Enter that confirms an IME candidate must not continue.
    await key.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
    expect(await calls(page, 'sweepScan')).toBe(0)
    await key.press('Enter')
    const recipient = dialog.getByLabel('Send to', { exact: true })
    const amount = dialog.getByRole('textbox', { name: /^Amount \(/ })
    await expect(recipient).toBeFocused()
    expect(await calls(page, 'sweepScan')).toBe(1)

    await recipient.fill('recipient-test-address')
    await amount.fill('abc')
    await amount.press('Enter')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(amount).toHaveAttribute('aria-invalid', 'true')
    await expect(amount).toHaveAccessibleDescription('Error: Enter a valid amount with up to 8 decimal places.')
    await expect(amount).toBeFocused()
    // The click moves focus to the button, so the dialog has to bring it back.
    await dialog.getByRole('button', { name: 'Review', exact: true }).click()
    await expect(amount).toBeFocused()
    expect(await calls(page, 'sweepBuild')).toBe(0)
    // Typing clears the message; so does Max.
    await amount.fill('abd')
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')
    await amount.press('Enter')
    await expect(amount).toHaveAttribute('aria-invalid', 'true')
    await dialog.getByRole('button', { name: 'Max', exact: true }).click()
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('Enter a valid amount', { exact: false })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Max ✓', exact: true }).click()
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')

    await amount.fill('0.5')
    await amount.press('Enter')
    const review = dialog.getByRole('region', { name: 'Review', exact: true })
    await expect(review).toBeFocused()
    await expect(review.getByRole('term').first()).toHaveText('To')
    await expect(review.getByRole('definition').first()).toHaveText('recipient-test-address')
    // Sending takes its own button: Enter on the summary does nothing.
    await page.keyboard.press('Enter')
    expect(await calls(page, 'sweepConfirm')).toBe(0)
    await dialog.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(recipient).toBeFocused()
    await expect(amount).toHaveValue('0.5')
    await recipient.press('Enter')
    await expect(review).toBeFocused()
    await dialog.getByRole('button', { name: 'Send', exact: true }).click()
    const done = dialog.getByRole('region', { name: 'Transaction broadcast', exact: true })
    await expect(done).toBeFocused()
    await expect(done.getByRole('heading', { name: 'Transaction broadcast', exact: true })).toBeVisible()
    expect(await calls(page, 'sweepBuild')).toBe(2)
    expect(await calls(page, 'sweepConfirm')).toBe(1)
  } finally { await app.close() }
})

test('a failed scan says why and puts the cursor back in the key', async () => {
  const { app, page } = await launchWalletUi('sweep=1&sweep-scan-hold=1&sweep-scan-fail=1')
  try {
    const { dialog, key } = await enterKey(page)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Scanning…', exact: true })).toBeDisabled()
    // The scan can be abandoned, but not started twice.
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeEnabled()
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled()
    await key.press('Enter')
    expect(await calls(page, 'sweepScan')).toBe(1)
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).focus()
    await release(page, 'releaseScan')
    await expect(dialog.getByRole('alert')).toHaveText('Could not read the balance of this key.')
    await expect(key).toHaveAttribute('aria-invalid', 'true')
    await expect(key).toHaveAccessibleDescription('Held in memory for this flow only — nothing is written to disk. Could not read the balance of this key.')
    await expect(key).toBeFocused()
    await key.fill('synthetic-fixture-key-2')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(key).not.toHaveAttribute('aria-invalid', 'true')
  } finally { await app.close() }
})

test('Escape abandons a scan in progress', async () => {
  const { app, page } = await launchWalletUi('sweep=1&sweep-scan-hold=1')
  try {
    const { dialog, key } = await enterKey(page)
    await key.press('Enter')
    await expect(dialog.getByRole('button', { name: 'Scanning…', exact: true })).toBeDisabled()
    expect(await calls(page, 'sweepCancel')).toBe(0)
    await page.keyboard.press('Escape')
    await expect(key).toHaveCount(0)
    expect(await calls(page, 'sweepCancel')).toBe(1)
  } finally { await app.close() }
})

test('a review that fails keeps the dialog locked while it runs and returns focus to the form', async () => {
  const { app, page } = await launchWalletUi('sweep=1&sweep-build-hold=1')
  try {
    const { dialog, key } = await enterKey(page)
    await key.press('Enter')
    const recipient = dialog.getByLabel('Send to', { exact: true })
    const amount = dialog.getByRole('textbox', { name: /^Amount \(/ })
    await recipient.fill('recipient-test-address')
    await amount.fill('1')
    await dialog.getByRole('button', { name: 'Review', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Preparing…', exact: true })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeDisabled()
    await page.keyboard.press('Escape')
    expect(await calls(page, 'sweepCancel')).toBe(0)
    await focusLost(page)
    await release(page, 'releaseBuild')
    // The wallet says the amount is what it cannot cover.
    await expect(amount).toHaveAccessibleDescription(/Error: Not enough balance to cover this amount plus the network fee\.$/)
    await expect(amount).toBeFocused()
    await expect(recipient).not.toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await amount.fill('0.5')
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')
  } finally { await app.close() }
})

test('the second click of a double-click on Review does not press Send', async () => {
  const { app, page } = await launchWalletUi('sweep=1')
  try {
    const { dialog, key } = await enterKey(page)
    await key.press('Enter')
    await dialog.getByLabel('Send to', { exact: true }).fill('recipient-test-address')
    await dialog.getByRole('button', { name: 'Max', exact: true }).click()
    await dialog.getByRole('button', { name: 'Review', exact: true }).click()
    const send = dialog.getByRole('button', { name: 'Send', exact: true })
    const box = (await send.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down({ clickCount: 2 })
    await page.mouse.up({ clickCount: 2 })
    await expect(send).toBeFocused()
    expect(await calls(page, 'sweepConfirm')).toBe(0)
    await send.click()
    await expect(dialog.getByRole('region', { name: 'Transaction broadcast', exact: true })).toBeFocused()
    expect(await calls(page, 'sweepConfirm')).toBe(1)
  } finally { await app.close() }
})

test('a key send names each missing or wrong field instead of disabling its button', async () => {
  const { app, page } = await launchWalletUi('sweep=1')
  try {
    const dialog = page.getByRole('dialog', { name: 'Send from a key', exact: true })
    const next = dialog.getByRole('button', { name: 'Continue', exact: true })
    // Before the privacy gate there is no field to fix, so there is nothing to send.
    await expect(next).toBeDisabled()
    await dialog.getByRole('button', { name: 'Enter private key', exact: true }).click()
    const key = dialog.getByLabel('Private key', { exact: true })
    await expect(key).toHaveAttribute('required', '')
    await expect(next).toBeEnabled()
    await expect(key).not.toHaveAttribute('aria-invalid', 'true')
    await next.click()
    await expect(key).toHaveAttribute('aria-invalid', 'true')
    await expect(key).toHaveAccessibleDescription('Held in memory for this flow only — nothing is written to disk. Error: Enter a private key.')
    await expect(key).toBeFocused()
    expect(await calls(page, 'inspectKey')).toBe(0)

    // A key that cannot be used is read on the press and reported under the field.
    await key.fill('synthetic-foreign-key')
    await expect(key).not.toHaveAttribute('aria-invalid', 'true')
    await key.press('Enter')
    await expect(key).toHaveAccessibleDescription('Held in memory for this flow only — nothing is written to disk. Error: This key belongs to another network.')
    await expect(key).toBeFocused()
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(next).toBeEnabled()
    expect(await calls(page, 'inspectKey')).toBe(1)
    expect(await calls(page, 'sweepScan')).toBe(0)

    // Leaving an edited field shows its error without a press.
    await key.fill('synthetic-foreign-key-2')
    await key.fill('')
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).focus()
    await expect(key).toHaveAccessibleDescription(/Error: Enter a private key\.$/)

    // A good key continues at once: the press does not wait for the preview.
    await key.fill('synthetic-fixture-key')
    await key.press('Enter')
    const recipient = dialog.getByLabel('Send to', { exact: true })
    const amount = dialog.getByRole('textbox', { name: /^Amount \(/ })
    await expect(recipient).toBeFocused()
    expect(await calls(page, 'sweepScan')).toBe(1)

    const review = dialog.getByRole('button', { name: 'Review', exact: true })
    await expect(review).toBeEnabled()
    await expect(recipient).toHaveAttribute('required', '')
    await expect(amount).toHaveAttribute('required', '')
    await review.click()
    await expect(recipient).toHaveAccessibleDescription('Error: Enter a recipient address.')
    await expect(amount).toHaveAccessibleDescription('Error: Enter an amount or use Max.')
    await expect(recipient).toBeFocused()
    await recipient.fill('recipient-test-address')
    await expect(recipient).not.toHaveAttribute('aria-invalid', 'true')
    await expect(amount).toHaveAttribute('aria-invalid', 'true')
    // More than the key holds is caught before anything is built.
    await amount.fill('9')
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')
    await recipient.focus()
    await expect(amount).toHaveAccessibleDescription('Error: Amount exceeds the available balance of 1.')
    await review.click()
    await expect(amount).toBeFocused()
    expect(await calls(page, 'sweepBuild')).toBe(0)
    // Max needs no amount.
    await dialog.getByRole('button', { name: 'Max', exact: true }).click()
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')
    await expect(amount).not.toHaveAttribute('required', '')
    await review.click()
    await expect(dialog.getByRole('region', { name: 'Review', exact: true })).toBeFocused()
    expect(await calls(page, 'sweepBuild')).toBe(1)
  } finally { await app.close() }
})
