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
