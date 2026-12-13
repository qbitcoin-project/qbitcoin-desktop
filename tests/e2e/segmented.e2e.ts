import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

async function openScreen(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name, exact: true }).click()
}

test('a choice in a dialog is one tab stop and follows the arrow keys', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await openScreen(page, 'Settings')
    await page.getByRole('button', { name: 'Add wallet' }).click()
    const dialog = page.getByRole('dialog')
    const type = dialog.getByRole('radiogroup', { name: 'Wallet type' })
    const name = dialog.getByRole('textbox', { name: 'Wallet name' })
    await expect(type.getByRole('radio')).toHaveCount(4)
    await expect(dialog.getByRole('tab')).toHaveCount(0)
    await expect(type.getByRole('radio', { name: 'New wallet' })).toBeChecked()
    await expect(name).toBeFocused()
    // Every label stays on one line.
    expect(await type.locator('.segmented-btn').evaluateAll((segments) => segments.every((segment) => segment.getClientRects().length === 1 && segment.scrollHeight <= segment.clientHeight))).toBe(true)

    await page.keyboard.press('Shift+Tab')
    await expect(type.getByRole('radio', { name: 'New wallet' })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(type.getByRole('radio', { name: 'Recovery phrase' })).toBeChecked()
    await expect(type.getByRole('radio', { name: 'Recovery phrase' })).toBeFocused()
    await expect(type.getByRole('radio', { name: 'New wallet' })).not.toBeChecked()
    await expect(dialog.getByRole('radiogroup', { name: 'Watch source type' })).toHaveCount(0)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect(type.getByRole('radio', { name: 'Watch-only' })).toBeChecked()
    await expect(type.getByRole('radio', { name: 'Watch-only' })).toBeFocused()
    await expect(dialog.getByRole('radiogroup', { name: 'Watch source type' })).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(type.getByRole('radio', { name: 'New wallet' })).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(name).toBeFocused()
  } finally { await app.close() }
})

test('Convert directions are tabs that switch with the arrow keys and name their panel', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await openScreen(page, 'Convert')
    const tabs = page.getByRole('tablist', { name: 'Conversion direction' })
    const up = tabs.getByRole('tab', { name: /^BTC →/ })
    const down = tabs.getByRole('tab', { name: /→ BTC$/ })
    await expect(up).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel', { name: /^BTC →/ })).toContainText('1 · Deposit BTC')

    await up.focus()
    await page.keyboard.press('ArrowRight')
    await expect(down).toBeFocused()
    await expect(down).toHaveAttribute('aria-selected', 'true')
    await expect(up).toHaveAttribute('aria-selected', 'false')
    await expect(page.getByRole('tabpanel')).toHaveCount(1)
    await expect(page.getByRole('tabpanel', { name: /→ BTC$/ })).toContainText('Conversions to BTC')

    await page.keyboard.press('Tab')
    await expect(tabs.getByRole('tab').and(page.locator(':focus'))).toHaveCount(0)
    expect(await page.evaluate(() => document.activeElement?.closest('[role="tabpanel"]') !== null)).toBe(true)
    await page.keyboard.press('Shift+Tab')
    await expect(down).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(up).toBeFocused()
    await expect(up).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel', { name: /^BTC →/ })).toBeVisible()
  } finally { await app.close() }
})

test('Receive address types are tabs and focus enters on the selected one', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await openScreen(page, 'Receive')
    const tabs = page.getByRole('tablist', { name: 'Address type' })
    const falcon = tabs.getByRole('tab', { name: 'Falcon-512' })
    await falcon.click()
    await expect(page.getByRole('tabpanel', { name: 'Falcon-512' })).toContainText('falcon-test-address')
    await page.getByRole('button', { name: 'New address', exact: true }).focus()
    for (let i = 0; i < 4 && !(await falcon.evaluate((tab) => tab === document.activeElement)); i++) await page.keyboard.press('Shift+Tab')
    await expect(falcon).toBeFocused()
    await expect(tabs.getByRole('tab', { name: 'ECDSA', exact: true })).not.toBeFocused()

    await page.emulateMedia({ forcedColors: 'active' })
    await expect(falcon).toHaveCSS('border-top-style', 'solid')
    await expect(falcon).toHaveCSS('border-top-width', '2px')
    await expect(tabs.getByRole('tab', { name: 'ECDSA', exact: true })).toHaveCSS('border-top-style', 'none')
  } finally { await app.close() }
})

test('the network switch is a group of buttons that asks before switching', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await openScreen(page, 'Settings')
    const network = page.getByRole('group', { name: 'Network' })
    const mainnet = network.getByRole('button', { name: 'Mainnet', exact: true })
    const testnet = network.getByRole('button', { name: 'Testnet', exact: true })
    await expect(mainnet).toHaveAttribute('aria-current', 'true')
    await expect(testnet).not.toHaveAttribute('aria-current')
    await expect(network.getByRole('button', { name: 'Custom', exact: true })).toBeDisabled()
    await expect(network.getByRole('tab')).toHaveCount(0)

    await mainnet.focus()
    await page.keyboard.press('ArrowRight')
    await expect(mainnet).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(testnet).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Switch to Testnet?' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(mainnet).toHaveAttribute('aria-current', 'true')
  } finally { await app.close() }
})
