import { expect, test } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

test('a token row is named by what it does', async () => {
  const { app, page } = await launchWalletUi()
  try {
    const row = page.getByRole('main').getByRole('button', { name: 'Send Test Token TOK 5', exact: true })
    await expect(row).toHaveCount(1)
    await row.click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send')
  } finally { await app.close() }
})

test('navigation items keep their names when the sidebar is collapsed', async () => {
  const { app, page } = await launchWalletUi('collapsed=1')
  try {
    const nav = page.getByRole('navigation', { name: 'Primary' })
    for (const name of ['Wallet', 'Send', 'Receive', 'Activity', 'Coins', 'Settings', 'Lock wallet']) {
      const item = nav.getByRole('button', { name, exact: true })
      await expect(item).toHaveAttribute('aria-label', name)
      await expect(item).toHaveText('')
    }
    const settings = nav.getByRole('button', { name: 'Settings', exact: true })
    await settings.click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
    await expect(settings).toHaveAttribute('aria-current', 'page')
  } finally { await app.close() }
})

test('an icon button shows its hint on hover and on keyboard focus', async () => {
  const { app, page } = await launchWalletUi('collapsed=1')
  try {
    const nav = page.getByRole('navigation', { name: 'Primary' })
    const settings = nav.getByRole('button', { name: 'Settings', exact: true })
    const hint = page.locator('.hint:popover-open')
    await expect(nav.locator('button[title]')).toHaveCount(0)

    await settings.hover()
    await expect(hint).toHaveText('Settings')
    const [button, shown] = [await settings.boundingBox(), await hint.boundingBox()]
    expect(shown!.x).toBeGreaterThanOrEqual(button!.x + button!.width)
    expect(Math.abs(shown!.y + shown!.height / 2 - (button!.y + button!.height / 2))).toBeLessThan(6)
    await page.keyboard.press('Escape')
    await expect(hint).toHaveCount(0)

    await page.mouse.move(600, 400)
    await nav.getByRole('button', { name: 'Coins', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(settings).toBeFocused()
    await expect(hint).toHaveText('Settings')
    await page.keyboard.press('Tab')
    await expect(hint).toHaveText('Lock wallet')
  } finally { await app.close() }
})

test('a hint may be shorter than the name of its button', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const rename = page.getByRole('button', { name: 'Rename wallet Imported key', exact: true })
    await rename.scrollIntoViewIfNeeded()
    await rename.hover()
    await expect(page.locator('.hint:popover-open')).toHaveText('Rename')
    await expect(page.locator('button[title]')).toHaveCount(0)
  } finally { await app.close() }
})
