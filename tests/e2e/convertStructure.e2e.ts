import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

type HookWindow = { walletUiTest: { depositAvailable: boolean } }

const FEE_NOTE = 'The network fee is subtracted from this amount at review.'

async function openConvert(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
}

async function setDeposit(page: Page, available: boolean): Promise<void> {
  await page.evaluate((value) => { (window as unknown as HookWindow).walletUiTest.depositAvailable = value }, available)
}

test('every Convert card has a heading in both directions', async () => {
  const { app, page } = await launchWalletUi()
  try {
    await openConvert(page)
    const headings = page.getByRole('main').getByRole('heading', { level: 2 })
    await expect(headings).toHaveText([/^1 · Deposit BTC$/, /^2 · Convert to /, /^3 · Conversions$/])
    await page.getByRole('tab', { name: /→ BTC$/ }).click()
    await expect(headings).toHaveText([/^1 · Convert .+ to BTC$/, /^2 · Conversions to BTC$/])
  } finally { await app.close() }
})

test('the fee note is there before the deposit, so the form does not move when it arrives', async () => {
  const { app, page } = await launchWalletUi('pending=1')
  try {
    await page.clock.install()
    await page.reload()
    await setDeposit(page, false)
    await openConvert(page)
    const amount = page.getByRole('textbox', { name: 'Amount in BTC' })
    const submit = page.locator('.convert-card').filter({ has: amount }).getByRole('button').last()
    const gap = async (): Promise<number> => ((await submit.boundingBox())?.y ?? 0) - ((await amount.boundingBox())?.y ?? 0)
    await expect(submit).toHaveText(/^Waiting for BTC deposit/)
    await expect(page.getByText(FEE_NOTE, { exact: true })).toBeVisible()
    const before = await gap()

    await setDeposit(page, true)
    await page.clock.fastForward(30_000)
    await expect(submit).toHaveText('Review conversion')
    await expect(amount).toHaveValue('1')
    await expect(page.getByText(FEE_NOTE, { exact: true })).toBeVisible()
    expect(await gap()).toBe(before)
  } finally { await app.close() }
})
