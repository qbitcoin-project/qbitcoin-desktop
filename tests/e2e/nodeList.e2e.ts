import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

const nodeCalls = (page: Page) => page.evaluate(() => (window as unknown as { walletUiTest: { calls: { method: string; args: unknown[] }[] } }).walletUiTest.calls
  .filter((call) => call.method === 'selectNode' || call.method === 'removeCustomNode')
  .map((call) => [call.method, ...call.args.filter((arg) => arg != null)].join(' ')))

const row = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('a node is chosen by its Use button, and its other actions leave the choice alone', async () => {
  const { app, page } = await launchWalletUi('nodes=1')
  try {
    await button(page, 'Settings').click()
    await expect(row(page, 'Node A')).toHaveAttribute('aria-current', 'true')
    await expect(row(page, 'Node A')).toContainText('In use')
    await expect(button(page, 'Use Node A')).toHaveCount(0)
    await expect(page.getByRole('radio')).toHaveCount(0)

    // The row is not a control: a click on it changes nothing.
    await row(page, 'Node C').getByText('Node C', { exact: true }).click()
    expect(await nodeCalls(page)).toEqual([])

    await button(page, 'Use Node C').click()
    await expect(row(page, 'Node C')).toHaveAttribute('aria-current', 'true')
    // The pressed button is gone, so the keyboard continues from the row.
    await expect(row(page, 'Node C')).toBeFocused()
    await expect(row(page, 'Node A')).not.toHaveAttribute('aria-current', 'true')
    await expect(button(page, 'Use Node A')).toBeVisible()
    expect(await nodeCalls(page)).toEqual(['selectNode custom https://c.example'])

    // Edit opens its dialog from the keyboard and by mouse, and switches nothing.
    const edit = button(page, 'Edit your own node')
    const dialog = page.getByRole('dialog', { name: 'Your own node', exact: true })
    for (const key of ['Enter', 'Space']) {
      await edit.focus()
      await page.keyboard.press(key)
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(edit).toBeFocused()
    }
    await edit.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await nodeCalls(page)).toEqual(['selectNode custom https://c.example'])

    await button(page, 'Use your own node').focus()
    await page.keyboard.press('Enter')
    await expect(row(page, 'Your own node')).toHaveAttribute('aria-current', 'true')
    await expect(row(page, 'Your own node')).toBeFocused()

    // Removing a node asks for nothing else, and focus moves to the next action.
    await button(page, 'Remove Node C').focus()
    await page.keyboard.press('Enter')
    await expect(row(page, 'Node C')).toHaveCount(0)
    await expect(button(page, 'Add public node')).toBeFocused()
    await expect(row(page, 'Your own node')).toHaveAttribute('aria-current', 'true')
    expect(await nodeCalls(page)).toEqual(['selectNode custom https://c.example', 'selectNode own', 'removeCustomNode https://c.example'])
  } finally {
    await app.close()
  }
})

test('a node that cannot be switched to is reported, and the choice stays', async () => {
  const { app, page } = await launchWalletUi('nodes=1&node-fail=1')
  try {
    await button(page, 'Settings').click()
    const use = button(page, 'Use your own node')
    await use.click()
    await expect(page.getByRole('alert')).toHaveText('Could not switch the node. Try again.')
    await expect(row(page, 'Node A')).toHaveAttribute('aria-current', 'true')
    await expect(use).toBeFocused()

    // The next change clears the message.
    await button(page, 'Use Node C').click()
    await expect(row(page, 'Node C')).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('alert')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('an own node that is not set offers only to set it up', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await button(page, 'Settings').click()
    await expect(page.getByText(/^This build ships no public node/)).toBeVisible()
    await expect(row(page, 'Your own node')).toContainText('Not set')
    await expect(button(page, 'Use your own node')).toHaveCount(0)
    await expect(page.getByRole('listitem').filter({ hasText: 'In use' })).toHaveCount(0)

    await button(page, 'Set up your own node').click()
    const dialog = page.getByRole('dialog', { name: 'Your own node', exact: true })
    const url = dialog.getByLabel('Node URL', { exact: true })
    const setCalls = () => page.evaluate(() => (window as unknown as { walletUiTest: { calls: { method: string }[] } }).walletUiTest.calls.filter((call) => call.method === 'setOwnNode').length)
    // Save without an address names the missing field; the optional credentials are not asked for.
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(url).toHaveAccessibleDescription('Error: Enter a node URL.')
    await expect(url).toBeFocused()
    await expect(dialog.getByLabel('Node username', { exact: true })).not.toHaveAttribute('aria-invalid', 'true')
    expect(await setCalls()).toBe(0)
    // A node that does not answer is reported, and the address is the field to fix.
    await url.fill('http://unreachable.example')
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('alert')).toHaveText('Could not reach that node.')
    await expect(url).toHaveAttribute('aria-invalid', 'true')
    await expect(url).toBeFocused()
    await url.fill('http://own.example:8080')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(url).not.toHaveAttribute('aria-invalid', 'true')
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(row(page, 'Your own node')).toHaveAttribute('aria-current', 'true')
    await expect(row(page, 'Your own node')).toContainText('own.example:8080')
    // The same button now edits the node, and the dialog gave focus back to it.
    const edit = button(page, 'Edit your own node')
    await expect(edit).toBeFocused()

    await edit.click()
    await dialog.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(button(page, 'Set up your own node')).toBeFocused()
    await expect(page.getByRole('listitem').filter({ hasText: 'In use' })).toHaveCount(0)
  } finally {
    await app.close()
  }
})
