import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

interface UpgradeHooks { upgradeOffline: boolean; releaseUpgrade?: () => void; calls: { method: string }[] }
type HookWindow = { walletUiTest: UpgradeHooks }

const ADDRESS = 'staging-test-address'

async function openConvert(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
}

async function expectDepositAddress(page: Page): Promise<void> {
  await expect(page.getByText(ADDRESS, { exact: true })).toBeVisible()
  await expect(page.locator('.convert-qr svg')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy address' })).toBeEnabled()
}

test('the deposit address shows while the balance is still being checked', async () => {
  const { app, page } = await launchWalletUi('upgrade-hold=1')
  try {
    await openConvert(page)
    await expectDepositAddress(page)
    await expect(page.getByText('Checking balance…', { exact: true })).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'Checking balance…' })).toBeDisabled()
    await expect(page.getByText('Loading conversions…', { exact: true })).toBeVisible()
    await expect(page.getByText('0 BTC', { exact: true })).toHaveCount(0)
    await expect(page.getByText(/Waiting for BTC deposit/)).toHaveCount(0)
    await expect(page.getByText('No conversions from this wallet yet.', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'Couldn’t' })).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as HookWindow).walletUiTest.calls.map((call) => call.method))).toContain('upgradeAddress')

    await page.waitForFunction(() => typeof (window as unknown as HookWindow).walletUiTest.releaseUpgrade === 'function')
    await page.evaluate(() => (window as unknown as HookWindow).walletUiTest.releaseUpgrade?.())
    await expect(page.getByRole('button', { name: 'Review conversion' })).toBeEnabled()
    await expect(page.getByText('1 BTC', { exact: true })).toBeVisible()
    await expect(page.getByText('No conversions from this wallet yet.', { exact: true })).toBeVisible()
    await expect(page.getByText('Checking balance…', { exact: true })).toHaveCount(0)
    await expectDepositAddress(page)
  } finally { await app.close() }
})

test('a failed balance check keeps the deposit address and offers a retry', async () => {
  const { app, page } = await launchWalletUi('upgrade-offline=1')
  try {
    await openConvert(page)
    await expectDepositAddress(page)
    const notice = page.getByRole('status').filter({ hasText: 'Couldn’t check' })
    await expect(notice).toContainText('Couldn’t check your BTC balance. Your deposit address still works.')
    await expect(notice).toHaveAttribute('data-variant', 'warning')
    await expect(page.getByText('fetch failed')).toHaveCount(0)
    await expect(page.getByText('— BTC', { exact: true })).toBeVisible()
    await expect(page.getByText('0 BTC', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Balance unavailable' })).toBeDisabled()
    await expect(page.getByText('Couldn’t load your conversions.', { exact: true })).toBeVisible()

    await page.evaluate(() => { (window as unknown as HookWindow).walletUiTest.upgradeOffline = false })
    await notice.getByRole('button', { name: 'Try again' }).click()
    await expect(notice).toHaveCount(0)
    await expect(page.getByText('1 BTC', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Review conversion' })).toBeEnabled()
    await expect(page.getByText('No conversions from this wallet yet.', { exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('a failed refresh keeps the last known balance', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await page.clock.install()
    await page.reload()
    await openConvert(page)
    await expect(page.getByText('1 BTC', { exact: true })).toBeVisible()
    await page.evaluate(() => { (window as unknown as HookWindow).walletUiTest.upgradeOffline = true })
    await page.clock.fastForward(30_000)
    const notice = page.getByRole('status').filter({ hasText: 'Couldn’t update' })
    await expect(notice).toContainText('Couldn’t update your BTC balance. Showing the last known balance.')
    await expect(page.getByText('1 BTC', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Review conversion' })).toBeEnabled()
    await expectDepositAddress(page)
  } finally { await app.close() }
})
