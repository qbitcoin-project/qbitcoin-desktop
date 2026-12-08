import { expect, test, type Page } from '@playwright/test'
import { launchWalletUi } from './walletUiHelpers'

const calls = (page: Page, method: string) => page.evaluate((name) => (window as unknown as { walletUiTest: { calls: { method: string }[] } }).walletUiTest.calls.filter((c) => c.method === name).length, method)

test('Enter submits a dialog form, and does nothing while the form is incomplete', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const rename = (label: string) => page.getByRole('button', { name: `Rename wallet ${label}`, exact: true })
    await rename('Imported key').click()
    const dialog = page.getByRole('dialog', { name: 'Rename wallet', exact: true })
    const name = dialog.getByLabel('Wallet name', { exact: true })
    await name.fill('')
    await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await name.press('Enter')
    await expect(dialog).toBeVisible()
    expect(await calls(page, 'renameWallet')).toBe(0)
    await name.fill('Cold key')
    await name.press('Enter')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Cold key', { exact: true })).toBeVisible()
    await expect(rename('Cold key')).toBeFocused()

    await page.getByRole('button', { name: 'Add contact', exact: true }).click()
    const contact = page.getByRole('dialog', { name: 'Add contact', exact: true })
    await contact.getByLabel('Contact name', { exact: true }).fill('Alice')
    const address = contact.getByLabel('Contact address', { exact: true })
    await expect(address).toHaveAttribute('spellcheck', 'false')
    await address.fill('not-an-address')
    await address.press('Enter')
    await expect(contact.getByRole('alert')).toHaveText('That address is not valid.')
    await expect(address).toHaveAttribute('aria-invalid', 'true')
    await address.fill('alice-test-address')
    await expect(address).not.toHaveAttribute('aria-invalid', 'true')
    await address.press('Enter')
    await expect(contact).toHaveCount(0)
    await expect(page.getByText('alice-test-address', { exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('a failed attempt says why and puts the cursor in the field to fix', async () => {
  const { app, page } = await launchWalletUi('accounts=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Add public node', exact: true }).click()
    const node = page.getByRole('dialog', { name: 'Add a public node', exact: true })
    const url = node.getByLabel('Public node URL', { exact: true })
    await expect(url).toBeFocused()
    await expect(node.getByRole('alert')).toHaveCount(0)
    await url.fill('https://unreachable.example')
    // The click moves focus to the button, so the dialog has to bring it back.
    await node.getByRole('button', { name: 'Check & add', exact: true }).click()
    await expect(node.getByRole('alert')).toHaveText('Could not reach that node.')
    await expect(url).toHaveAttribute('aria-invalid', 'true')
    await expect(url).toBeFocused()
    // Typing clears the message; the corrected form goes through with Enter.
    await url.fill('https://node.example')
    await expect(node.getByRole('alert')).toHaveCount(0)
    await expect(url).not.toHaveAttribute('aria-invalid', 'true')
    await url.press('Enter')
    await expect(node).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Use node.example', exact: true })).toBeVisible()

    const change = page.getByRole('button', { name: 'Change', exact: true })
    await change.click()
    const form = page.getByRole('dialog', { name: 'Change password', exact: true })
    const current = form.getByLabel('Current password', { exact: true })
    const next = form.getByLabel('New password', { exact: true })
    const confirm = form.getByLabel('Confirm new password', { exact: true })
    // The length rule is on screen before anything is typed, and read with the field.
    await expect(next).toHaveAccessibleDescription('At least 8 characters.')
    await current.fill('wrong')
    await next.fill('new-test-password')
    await confirm.fill('new-test-password')
    await confirm.press('Enter')
    await expect(form.getByRole('alert')).toHaveText('Incorrect password — try again.')
    await expect(current).toHaveAttribute('aria-invalid', 'true')
    await expect(current).toBeFocused()
    await current.fill('right')
    await expect(form.getByRole('alert')).toHaveCount(0)
    await current.press('Enter')
    await expect(form).toHaveCount(0)
    expect(await calls(page, 'changePassword')).toBe(2)
    await expect(change).toBeFocused()
  } finally { await app.close() }
})

test('a rename that fails is reported in the dialog', async () => {
  const { app, page } = await launchWalletUi('accounts=1&rename-fail=1')
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Rename wallet Imported key', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Rename wallet', exact: true })
    const name = dialog.getByLabel('Wallet name', { exact: true })
    await name.fill('Cold key')
    const save = dialog.getByRole('button', { name: 'Save', exact: true })
    await save.click()
    await expect(dialog.getByRole('alert')).toHaveText('Could not rename this wallet. Try again.')
    // Nothing is wrong with the name, so it is kept and Save stays ready for another try.
    await expect(name).toHaveValue('Cold key')
    await expect(name).not.toHaveAttribute('aria-invalid', 'true')
    await expect(save).toBeFocused()
  } finally { await app.close() }
})
