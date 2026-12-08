import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const section = (page: Page, name: string) => page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) })

test('Settings is one main region with a heading per section and lists of wallets and contacts', async () => {
  const { app, page } = await launchWalletUi('accounts=2&contacts=1&nodes=1')
  try {
    const main = page.getByRole('main')
    await expect(main).toHaveCount(1)
    await button(page, 'Settings').click()
    await expect(main).toHaveCount(1)
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Settings')
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Accounts', 'Network & connection', 'Security', 'Wallet backup', 'Contacts', 'Preferences'])

    const wallets = section(page, 'Accounts').getByRole('listitem')
    await expect(wallets).toHaveCount(3)
    await expect(wallets.nth(2)).toContainText('Cold vault')
    const contacts = section(page, 'Contacts').getByRole('listitem')
    await expect(contacts).toHaveCount(2)
    await expect(contacts.nth(1)).toContainText('bob-test-address')
  } finally {
    await app.close()
  }
})

test('every button in Settings has a name of its own, and opens what it names', async () => {
  const { app, page } = await launchWalletUi('accounts=2&contacts=1&nodes=1')
  try {
    await button(page, 'Settings').click()
    for (const name of ['Rename wallet Imported key', 'Remove wallet Imported key', 'Rename wallet Cold vault', 'Remove wallet Cold vault', 'Edit contact Alice', 'Edit contact Bob']) {
      await expect(button(page, name)).toHaveCount(1)
    }
    // The wallet that cannot be removed has neither button.
    await expect(button(page, 'Rename wallet Main Wallet')).toHaveCount(0)
    await expect(button(page, 'Remove wallet Main Wallet')).toHaveCount(0)
    const names = await page.getByRole('main').getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''))
    expect(names.filter((name, index) => name === '' || names.indexOf(name) !== index)).toEqual([])

    const edit = button(page, 'Edit contact Bob')
    await edit.click()
    const contact = page.getByRole('dialog', { name: 'Edit contact', exact: true })
    await expect(contact.getByLabel('Contact name', { exact: true })).toHaveValue('Bob')
    await page.keyboard.press('Escape')
    await expect(contact).toHaveCount(0)
    await expect(edit).toBeFocused()

    await button(page, 'Rename wallet Cold vault').click()
    const rename = page.getByRole('dialog', { name: 'Rename wallet', exact: true })
    await expect(rename.getByLabel('Wallet name', { exact: true })).toHaveValue('Cold vault')
    await page.keyboard.press('Escape')
    await expect(rename).toHaveCount(0)

    await button(page, 'Remove wallet Cold vault').click()
    const remove = page.getByRole('dialog', { name: 'Remove watch wallet', exact: true })
    await expect(remove).toContainText('Cold vault')
  } finally {
    await app.close()
  }
})

test('row buttons are described by the address of their row', async () => {
  const { app, page } = await launchWalletUi('accounts=2&contacts=1')
  try {
    await button(page, 'Settings').click()
    await expect(button(page, 'Rename wallet Imported key')).toHaveAccessibleDescription('single-key…ress')
    await expect(button(page, 'Remove wallet Imported key')).toHaveAccessibleDescription('single-key…ress')
    await expect(button(page, 'Remove wallet Cold vault')).toHaveAccessibleDescription('watch-only…ress')
    await expect(button(page, 'Edit contact Alice')).toHaveAccessibleDescription('alice-test-address')
    await expect(button(page, 'Edit contact Bob')).toHaveAccessibleDescription('bob-test-address')
  } finally {
    await app.close()
  }
})

test('a long node detail wraps inside its row instead of being cut off', async () => {
  const { app, page } = await launchWalletUi('nodes=long')
  try {
    await button(page, 'Settings').click()
    const rows = section(page, 'Network & connection').getByRole('listitem')
    const short = rows.filter({ hasText: 'Node A' }).locator('.node-detail')
    const row = rows.filter({ hasText: 'Node D' })
    const long = row.locator('.node-detail')
    await expect(long).toHaveText('esplora.a-very-long-community-node-hostname.example Esplora REST added by you')
    expect(await long.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const height = async (detail: typeof long): Promise<number> => (await detail.boundingBox())?.height ?? 0
    expect(await height(long)).toBeGreaterThan(await height(short))

    const detail = rows.filter({ hasText: 'Node C' }).locator('.node-detail')
    const parts = detail.locator('span')
    await expect(parts).toHaveText(['c.example', 'Esplora REST', 'added by you'])
    await expect(detail).toHaveCSS('overflow-x', 'clip')
    const boxes = await parts.evaluateAll((spans) => spans.map((span) => {
      const box = span.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, height: box.height, separator: getComputedStyle(span, '::before').content }
    }))
    expect(new Set(boxes.map((box) => box.height)).size).toBe(1)
    expect(boxes.map((box) => box.separator.includes('·'))).toEqual([false, true, true])
    expect(boxes[1]!.top).toBe(boxes[0]!.top)
    expect(boxes[1]!.left).toBeGreaterThan(boxes[0]!.right)
    expect(boxes[2]!.top).toBeGreaterThan(boxes[0]!.top)
    expect(boxes[2]!.left).toBe(boxes[0]!.left)
    expect(boxes[2]!.left).toBe((await detail.boundingBox())!.x)

    const use = row.getByRole('button', { name: 'Use Node D', exact: true })
    const rowBox = await row.boundingBox()
    const useBox = await use.boundingBox()
    const detailBox = await long.boundingBox()
    expect(rowBox !== null && useBox !== null && detailBox !== null).toBe(true)
    expect(detailBox!.x + detailBox!.width).toBeLessThanOrEqual(useBox!.x)
    expect(useBox!.x + useBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width)
  } finally {
    await app.close()
  }
})

test('the keyboard focus ring is drawn in the full accent colour in both themes', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await button(page, 'Settings').click()
    await page.keyboard.press('Tab')
    for (const theme of ['dark', 'light']) {
      const ring = await page.evaluate((name) => {
        if (name === 'light') document.documentElement.setAttribute('data-theme', 'light')
        else document.documentElement.removeAttribute('data-theme')
        const probe = document.createElement('span')
        probe.style.color = 'var(--primary)'
        document.body.append(probe)
        const accent = getComputedStyle(probe).color
        probe.remove()
        const focused = document.activeElement as Element
        const style = getComputedStyle(focused)
        return { accent, colour: style.outlineColor, line: style.outlineStyle, width: style.outlineWidth, keyboard: focused.matches('button:focus-visible') }
      }, theme)
      expect(ring.accent).toMatch(/^rgb\(/)
      expect(ring).toEqual({ accent: ring.accent, colour: ring.accent, line: 'solid', width: '2px', keyboard: true })
    }
  } finally {
    await app.close()
  }
})
