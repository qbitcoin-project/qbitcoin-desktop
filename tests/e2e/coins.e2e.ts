import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

async function calls(page: Page, method: string) {
  return page.evaluate((name) => (window as unknown as { walletUiTest: { calls: { method: string; args: unknown[] }[] } }).walletUiTest.calls.filter((c) => c.method === name), method)
}

async function openCoins(page: Page) {
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Coins', exact: true }).click()
  const list = page.getByRole('list', { name: 'Coins', exact: true })
  await expect(list.getByRole('listitem')).toHaveCount(6)
  return list
}

test('coins are a list whose checkboxes name their coin and say why one cannot be picked', async () => {
  const { app, page } = await launchWalletUi('maturity=1')
  try {
    const list = await openCoins(page)
    await expect(list.locator('[title]:not([title=""])')).toHaveCount(0)
    await expect(list.locator('[style]')).toHaveCount(0)

    const boxes = list.getByRole('checkbox')
    await expect(boxes).toHaveCount(6)
    const first = boxes.first()
    await expect(first).toHaveAccessibleName(/^Select classical-test-address, 1 /)
    await expect(first).toBeEnabled()

    const frozen = list.getByRole('listitem').filter({ has: page.locator('.pill', { hasText: 'Frozen' }) }).getByRole('checkbox')
    await expect(frozen).toBeDisabled()
    await expect(frozen).toHaveAccessibleDescription('Frozen, unfreeze to select')

    const token = list.getByRole('listitem').filter({ hasText: 'TOK' }).first()
    await expect(token.getByRole('checkbox')).toBeDisabled()
    await expect(token.getByText('Tokens are sent from the Tokens panel, not coin control', { exact: true })).toBeVisible()
    await expect(token.getByRole('checkbox')).toHaveAccessibleDescription(/Tokens are sent from the Tokens panel/)

    const unverified = list.getByRole('listitem').filter({ hasText: 'Maturity unavailable' })
    await expect(unverified.getByRole('checkbox')).toBeDisabled()
    await expect(unverified.getByRole('checkbox')).toHaveAccessibleDescription('Maturity unavailable')

    const maturing = list.getByRole('listitem').filter({ hasText: 'Maturing stake' })
    await expect(maturing.getByRole('checkbox')).toBeEnabled()
    await expect(maturing.getByRole('checkbox')).toHaveAccessibleDescription(/^Matures at /)
  } finally { await app.close() }
})

test('a coin is selected, frozen and filtered from the keyboard', async () => {
  const { app, page } = await launchWalletUi('maturity=1')
  try {
    const list = await openCoins(page)
    const first = list.getByRole('checkbox').first()
    await first.focus()
    await page.keyboard.press('Space')
    await expect(first).toBeChecked()
    const bar = page.getByRole('group', { name: 'Selected coins', exact: true })
    await expect(bar).toContainText('1 selected')

    const freeze = list.getByRole('listitem').first().getByRole('button', { name: 'Freeze classical-test-address', exact: true })
    await expect(freeze).toHaveAttribute('aria-pressed', 'false')
    await freeze.focus()
    await expect(page.locator('.hint:popover-open')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(freeze).toHaveAttribute('aria-pressed', 'true')
    await expect(first).toBeDisabled()
    await expect(bar).toHaveCount(0)
    expect((await calls(page, 'setUtxoFrozen')).map((c) => c.args)).toEqual([['aa:0', true]])

    const filters = page.getByRole('group', { name: 'Filter coins', exact: true })
    await expect(filters.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const onlyFrozen = filters.getByRole('button', { name: 'Frozen', exact: true })
    await onlyFrozen.click()
    await expect(onlyFrozen).toHaveAttribute('aria-pressed', 'true')
    await expect(filters.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'false')
    await expect(list.getByRole('listitem')).toHaveCount(2)
  } finally { await app.close() }
})
