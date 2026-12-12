import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

const calls = (page: Page, method: string) => page.evaluate((name) => (window as unknown as { walletUiTest: { calls: { method: string }[] } }).walletUiTest.calls.filter((c) => c.method === name).length, method)

test('a dialog takes focus, keeps the keyboard inside and returns focus when dismissed', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const change = page.getByRole('button', { name: 'Change', exact: true })
    await change.click()
    const form = page.getByRole('dialog', { name: 'Change password', exact: true })
    const current = form.getByLabel('Current password', { exact: true })
    await expect(current).toBeFocused()
    await expect(form.getByRole('heading', { name: 'Change password', exact: true })).toBeVisible()
    // The page behind is inert: its controls cannot take focus.
    expect(await page.evaluate(() => {
      const outside = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'Add wallet')
      outside?.focus()
      return outside !== undefined && document.activeElement !== outside && document.activeElement?.closest('dialog') !== null
    })).toBe(true)
    const close = form.getByRole('button', { name: 'Close', exact: true })
    await close.focus()
    await page.keyboard.press('Shift+Tab')
    await expect(form.getByRole('button', { name: 'Update password', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()
    // A form keeps what was typed when the click lands outside it.
    await current.fill('typed')
    await page.mouse.click(5, 300)
    await expect(current).toHaveValue('typed')
    await page.keyboard.press('Escape')
    await expect(form).toHaveCount(0)
    await expect(change).toBeFocused()

    // Nothing to fill in: focus starts on the first action, and a click outside closes.
    const open = page.getByRole('button', { name: 'Export', exact: true })
    await open.click()
    const data = page.getByRole('dialog', { name: 'Watch descriptor', exact: true })
    await expect(data.getByRole('textbox', { name: 'Watch descriptor', exact: true })).toHaveValue('watch-test-descriptor')
    await expect(data.locator('.modal-foot').getByRole('button', { name: 'Close', exact: true })).toBeFocused()
    await page.mouse.click(5, 300)
    await expect(data).toHaveCount(0)
    await expect(open).toBeFocused()
  } finally { await app.close() }
})

test('a confirmation starts on the safe action and a running operation cannot be dismissed', async () => {
  const { app, page } = await launchWalletUi('accounts=1&rename-hold=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const remove = page.getByRole('button', { name: 'Remove wallet Imported key', exact: true })
    await remove.click()
    const confirm = page.getByRole('dialog', { name: 'Remove key wallet', exact: true })
    await expect(confirm.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(confirm).toHaveCount(0)
    await expect(remove).toBeFocused()
    expect(await calls(page, 'removeWallet')).toBe(0)

    await page.getByRole('button', { name: 'Rename wallet Imported key', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Rename wallet', exact: true })
    const name = dialog.getByLabel('Wallet name', { exact: true })
    await expect(name).toBeFocused()
    await name.fill('Cold key')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeDisabled()
    for (let n = 0; n < 4; n++) { await page.keyboard.press('Escape'); await expect(dialog).toBeVisible() }
    await page.mouse.click(5, 300)
    await expect(dialog).toBeVisible()
    await page.evaluate(() => (window as unknown as { walletUiTest: { releaseRename: () => void } }).walletUiTest.releaseRename())
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Cold key', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Rename wallet Cold key', exact: true })).toBeFocused()
  } finally { await app.close() }
})
