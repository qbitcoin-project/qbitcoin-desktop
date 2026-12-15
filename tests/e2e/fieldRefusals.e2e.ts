import { expect, test } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

// The main process refuses one typed value and names its field.
test('Send shows a refused recipient under the recipient field', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await page.getByRole('button', { name: 'Send', exact: true }).first().click()
    const recipient = page.getByLabel('Recipient address')
    const review = page.getByRole('button', { name: 'Review send', exact: true })
    await recipient.fill('not-an-address')
    await page.getByRole('textbox', { name: /^Amount in/ }).fill('0.5')
    await review.click()
    await expect(recipient).toBeFocused()
    await expect(recipient).toHaveAccessibleDescription('Error: That is not a valid address.')
    await expect(recipient).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(review).toBeEnabled()
    // Editing the field takes the refusal away.
    await recipient.fill('recipient-test-address')
    await expect(recipient).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('That is not a valid address.')).toHaveCount(0)
    await recipient.press('Enter')
    await expect(page.getByRole('button', { name: 'Confirm & send', exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('Send from a key shows a refused recipient under Send to', async () => {
  const { app, page } = await launchWalletUi('sweep=1')
  try {
    const dialog = page.getByRole('dialog', { name: 'Send from a key', exact: true })
    await dialog.getByRole('button', { name: 'Enter private key', exact: true }).click()
    const key = dialog.getByLabel('Private key', { exact: true })
    await key.fill('synthetic-fixture-key')
    await expect(dialog.getByText('synthetic-delegate-public-hash', { exact: true })).toBeVisible()
    await key.press('Enter')
    const recipient = dialog.getByLabel('Send to', { exact: true })
    await recipient.fill('not-an-address')
    await dialog.getByRole('textbox', { name: /^Amount \(/ }).fill('0.5')
    await dialog.getByRole('button', { name: 'Review', exact: true }).click()
    await expect(recipient).toBeFocused()
    await expect(recipient).toHaveAccessibleDescription('Error: That is not a valid address.')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await recipient.fill('recipient-test-address')
    await expect(recipient).not.toHaveAttribute('aria-invalid', 'true')
    await recipient.press('Enter')
    await expect(dialog.getByRole('region', { name: 'Review', exact: true })).toBeFocused()
  } finally { await app.close() }
})

test('Convert returns to the form with a refused address under its field', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await page.getByRole('button', { name: 'Convert', exact: true }).click()
    await page.getByRole('button', { name: 'All ✓', exact: true }).click()
    const amount = page.getByRole('textbox', { name: /^Amount in/ })
    const dest = page.getByRole('textbox', { name: 'Destination address' })
    await amount.fill('0.5')
    await dest.fill('not-an-address')
    await dest.press('Enter')
    await page.getByRole('button', { name: 'Convert now', exact: true }).click()
    await expect(dest).toBeFocused()
    await expect(dest).toHaveAccessibleDescription('Error: Enter a valid address of this chain to receive the credit.')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(amount).toHaveValue('0.5')
    // A failure that names no field stays on the review step.
    await dest.fill('recipient-test-address')
    await dest.press('Enter')
    await page.getByRole('button', { name: 'Convert now', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Nothing to convert: no BTC available on the staging address.')
    await page.getByRole('button', { name: 'Back', exact: true }).click()

    await page.getByRole('button', { name: /^Changed your mind\?/ }).click()
    const back = page.getByRole('textbox', { name: 'Return address' })
    await back.fill('bc1qqqqqqqqqqqq')
    await back.press('Enter')
    await expect(back).toBeFocused()
    await expect(back).toHaveAccessibleDescription('Error: That is not a valid address.')
    await expect(page.getByRole('alert')).toHaveCount(0)

    await page.getByRole('tab', { name: /→ BTC/ }).click()
    const to = page.getByRole('textbox', { name: 'BTC destination address' })
    await amount.fill('0.5')
    await to.fill('bc1qqqqqqqqqqqq')
    await to.press('Enter')
    // The navigation has a Convert button of its own.
    await page.getByRole('button', { name: 'Convert', exact: true }).last().click()
    await expect(to).toBeFocused()
    await expect(to).toHaveAccessibleDescription('Error: That is not a valid address.')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await to.fill('1BoatSLRHtKNngkdXEeobR76b53LETtpyT')
    await expect(to).not.toHaveAttribute('aria-invalid', 'true')
  } finally { await app.close() }
})

test('Convert shows a refused amount under the amount field', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await page.getByRole('button', { name: 'Convert', exact: true }).click()
    await page.getByRole('button', { name: 'All ✓', exact: true }).click()
    const amount = page.getByRole('textbox', { name: /^Amount in/ })
    await amount.fill('0.777')
    await page.getByRole('textbox', { name: 'Destination address' }).fill('recipient-test-address')
    await amount.press('Enter')
    await expect(amount).toBeFocused()
    await expect(amount).toHaveAccessibleDescription(/Error: Insufficient available balance for this amount plus the network fee\.$/)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await amount.fill('0.5')
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true')

    await page.getByRole('tab', { name: /→ BTC/ }).click()
    await amount.fill('0.777')
    await page.getByRole('textbox', { name: 'BTC destination address' }).fill('1BoatSLRHtKNngkdXEeobR76b53LETtpyT')
    await amount.press('Enter')
    await expect(amount).toBeFocused()
    await expect(amount).toHaveAccessibleDescription(/Error: Amount too small: the BTC payout would be dust\.$/)
    await expect(page.getByRole('alert')).toHaveCount(0)
  } finally { await app.close() }
})

test('a node of another chain is reported under the node URL', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Add public node', exact: true }).click()
    const node = page.getByRole('dialog', { name: 'Add a public node', exact: true })
    const url = node.getByLabel('Public node URL', { exact: true })
    await url.fill('https://wrong-chain.example')
    await url.press('Enter')
    await expect(url).toBeFocused()
    await expect(url).toHaveAccessibleDescription('Error: That node serves regtest, but this wallet runs on mainnet.')
    await expect(node.getByRole('alert')).toHaveCount(0)
    await url.fill('https://node.example')
    await expect(url).not.toHaveAttribute('aria-invalid', 'true')
  } finally { await app.close() }
})
