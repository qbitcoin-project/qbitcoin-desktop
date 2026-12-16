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

test('a copyable value is a button that says what it copies and how it went', async () => {
  const { app, page } = await launchWalletUi('notes=1')
  try {
    await page.locator('.activity-row').click()
    const drawer = page.getByRole('dialog', { name: 'Transaction detail' })
    const txid = drawer.getByRole('button', { name: 'Copy transaction ID', exact: true })
    await expect(txid).toHaveJSProperty('tagName', 'BUTTON')
    const full = await txid.getAttribute('aria-description')
    expect(full).not.toBeNull()
    const shown = await txid.textContent()
    expect(full!.length).toBeGreaterThan(shown!.length)
    await expect(drawer.locator('[role="button"]:not(button)')).toHaveCount(0)

    // The drawer slides in, so a first hover can land where the button no longer is.
    await expect(async () => {
      await page.mouse.move(0, 0)
      await txid.hover()
      await expect(page.locator('.hint:popover-open')).toHaveText(full!, { timeout: 2000 })
    }).toPass()

    await txid.focus()
    await page.keyboard.press('Enter')
    await expect(txid).toHaveText('Copied')
    await expect(page.locator('[data-live-region]')).toHaveText(/^Copied/)
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(full)
    await expect(txid).toHaveText(shown!)

    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')) })
    await page.keyboard.press('Enter')
    await expect(txid).toHaveText('Copy failed')
    await expect(page.locator('[data-live-region]')).toHaveText(/^Copy failed/)
    await drawer.getByRole('button', { name: 'Copy txid', exact: true }).click()
    await expect(drawer.getByRole('button', { name: 'Copy failed', exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('the copy button of an address reports the copy in its hint', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Receive', exact: true }).click()
    const copy = page.getByRole('button', { name: 'Copy address', exact: true }).first()
    await expect(copy).toBeEnabled()
    await copy.hover()
    const hint = page.locator('.hint:popover-open')
    await expect(hint).toHaveText('Copy')
    await copy.click()
    await expect(hint).toHaveText('Copied')
    await expect(copy).toHaveAttribute('data-copy', 'copied')
    await expect(page.locator('[data-live-region]')).toHaveText(/^Copied/)
  } finally { await app.close() }
})

test('Wallet, Receive and Coins have a heading or a name for each block', async () => {
  const { app, page } = await launchWalletUi()
  try {
    const main = page.getByRole('main')
    const nav = page.getByRole('navigation', { name: 'Primary' })
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Total balance', 'Recent activity', 'Tokens', 'Post-quantum secure'])
    for (const name of ['Total balance', 'Recent activity', 'Tokens', 'Post-quantum secure']) {
      await expect(main.getByRole('region', { name, exact: true })).toHaveCount(1)
    }
    await expect(main.getByRole('region', { name: 'Tokens', exact: true }).getByRole('button')).toHaveCount(1)

    await nav.getByRole('button', { name: 'Receive', exact: true }).click()
    await expect(main.getByRole('region', { name: 'Receiving address', exact: true }).getByRole('button', { name: 'Copy address', exact: true })).toHaveCount(2)

    await nav.getByRole('button', { name: 'Coins', exact: true }).click()
    await expect(main.getByRole('region', { name: 'Totals', exact: true }).getByRole('term')).toHaveText(['Spendable', 'Frozen', 'Coins'])
    await expect(main.getByRole('list', { name: 'Coins', exact: true })).toHaveCount(1)
  } finally { await app.close() }
})
