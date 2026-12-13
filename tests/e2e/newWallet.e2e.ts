import { join } from 'node:path'
import { _electron as electron, expect, test, type Locator, type Page } from '@playwright/test'
import { acceptPrivacy, focusApp, focusedWindow, freshUserData } from './privacyHelpers'

// Generated phrases stay out of traces, screenshots and videos.
test.use({ trace: 'off', screenshot: 'off', video: 'off' })
const MAIN = join(process.cwd(), 'out', 'main', 'index.js')
const PASSWORD = 'correct-horse-battery-staple'
const PRIMARY = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const SAVED = "I've saved these words somewhere safe"

async function launch(userData = freshUserData()) {
  const app = await electron.launch({ args: [MAIN, `--user-data-dir=${userData}`] })
  return { app, page: await focusedWindow(app), userData }
}
async function importPrimary(page: Page) {
  await page.getByRole('button', { name: 'I already have a wallet' }).click()
  await acceptPrivacy(page)
  await page.getByLabel('Recovery phrase').fill(PRIMARY)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Restore wallet', exact: true }).click()
  await page.getByRole('button', { name: 'Open my wallet' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
}
async function openDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Add wallet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add wallet', exact: true })
  await expect(dialog.getByRole('radio', { name: 'New wallet', exact: true })).toBeChecked()
  return dialog
}
const step = (dialog: Locator, number: 1 | 2 | 3) => dialog.getByRole('group', { name: new RegExp(`^Step ${String(number)} of 3: `) })
async function toPhraseStep(dialog: Locator) {
  await expect(step(dialog, 1)).toBeVisible()
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(step(dialog, 2)).toBeVisible()
}
async function showPhrase(dialog: Locator): Promise<string[]> {
  await acceptPrivacy(dialog)
  await expect(dialog.getByTestId('seed-word')).toHaveCount(12)
  const words = await dialog.getByTestId('seed-word').allTextContents()
  expect(words.every((word) => /^[a-z]{3,8}$/.test(word))).toBe(true)
  return words
}
// The three quiz fields, each with the place of its word in the phrase.
async function quiz(dialog: Locator) {
  const labels = await step(dialog, 3).locator('.field-label').allTextContents()
  expect(labels).toHaveLength(3)
  return labels.map((label) => ({ number: Number(label.replace('Word #', '')), field: dialog.getByRole('textbox', { name: label, exact: true }) }))
}
async function readBackup(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Reveal recovery phrase', exact: true })
  await dialog.getByLabel('Wallet password', { exact: true }).fill(PASSWORD)
  await focusApp(page)
  await dialog.getByRole('button', { name: 'Show recovery phrase', exact: true }).click()
  await expect(dialog.getByTestId('seed-word')).toHaveCount(12)
  const words = await dialog.getByTestId('seed-word').allTextContents()
  await dialog.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  return words
}

test('create a wallet with its own recovery phrase, back it up and find it after a restart', async () => {
  const first = await launch()
  let words: string[]
  try {
    const { page } = first
    await importPrimary(page)
    const dialog = await openDialog(page)
    const name = step(dialog, 1).getByRole('textbox', { name: 'Wallet name', exact: true })
    await expect(name).toBeFocused()
    await expect(dialog.getByRole('radiogroup', { name: 'Wallet type' }).getByRole('radio')).toHaveCount(4)
    // The first step holds no secret: a name, the wallet type and what to expect.
    await expect(dialog.getByTestId('privacy-continue')).toHaveCount(0)
    await expect(step(dialog, 1).getByText('The phrases of your other wallets do not restore it.')).toBeVisible()
    await name.fill('Vacation')
    await name.press('Enter')

    // The phrase has a step of its own, and the wallet type can no longer change under it.
    await expect(step(dialog, 2)).toBeVisible()
    await expect(dialog.getByRole('radiogroup', { name: 'Wallet type' })).toHaveCount(0)
    await expect(dialog.getByTestId('privacy-continue')).toBeFocused()
    await expect(dialog.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled()
    await expect(dialog.getByTestId('seed-word')).toHaveCount(0)
    words = await showPhrase(dialog)
    // Boolean assertions keep recovery material out of failure reports.
    expect(words.join(' ') === PRIMARY).toBe(false)
    const saved = dialog.getByRole('checkbox', { name: SAVED, exact: true })
    await expect(saved).toBeFocused()
    await expect(saved).toHaveAttribute('required', '')
    await saved.check()
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()

    // The last step shows no secret: no gate, no countdown, no wallet type to change.
    await expect(step(dialog, 3)).toBeVisible()
    await expect(dialog.getByRole('radiogroup', { name: 'Wallet type' })).toHaveCount(0)
    await expect(dialog.getByTestId('privacy-continue')).toHaveCount(0)
    await expect(dialog.getByRole('timer')).toHaveCount(0)
    await expect(dialog.getByTestId('seed-word')).toHaveCount(0)
    const asked = await quiz(dialog)
    await expect(asked[0]!.field).toBeFocused()
    for (const { number, field } of asked) {
      await expect(field).toHaveAttribute('required', '')
      await field.fill(words[number - 1]!)
    }
    await dialog.getByRole('button', { name: 'Create wallet', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.wallet-switch')).toContainText('Vacation')

    // It signs and stakes like any wallet with a phrase.
    await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Staking', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Review send', exact: true })).toBeVisible()
    await expect(page.getByText('Watch-only wallet', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    expect((await readBackup(page)).join(' ') === words.join(' ')).toBe(true)
  } finally { await first.app.close() }

  const second = await launch(first.userData)
  try {
    const { page } = second
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Unlock' }).click()
    await expect(page.locator('.wallet-switch')).toContainText('Vacation')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    expect((await readBackup(page)).join(' ') === words.join(' ')).toBe(true)
    await page.getByRole('button', { name: 'Remove wallet Vacation', exact: true }).click()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('Vacation', { exact: true })).toHaveCount(0)
  } finally { await second.app.close() }
})

test('the new wallet steps say what is missing and keep the phrase on the way back', async () => {
  const { app, page } = await launch()
  try {
    await importPrimary(page)
    const dialog = await openDialog(page)
    const name = dialog.getByRole('textbox', { name: 'Wallet name', exact: true })
    await name.fill('Trips')
    // A double-click moves one step: the next one has nothing to send yet.
    await dialog.getByRole('button', { name: 'Continue', exact: true }).dblclick()
    await expect(step(dialog, 2)).toBeVisible()
    const words = await showPhrase(dialog)
    const saved = dialog.getByRole('checkbox', { name: SAVED, exact: true })
    const next = dialog.getByRole('button', { name: 'Continue', exact: true })
    const create = dialog.getByRole('button', { name: 'Create wallet', exact: true })

    // The phrase is on screen, so the button works and names the missing confirmation.
    await expect(next).toBeEnabled()
    await expect(saved).not.toHaveAttribute('aria-invalid', 'true')
    await next.click()
    await expect(step(dialog, 2)).toBeVisible()
    await expect(saved).toHaveAttribute('aria-invalid', 'true')
    await expect(saved).toHaveAccessibleDescription('Error: Confirm that you saved the words.')
    await expect(saved).toBeFocused()
    await saved.check()
    await expect(saved).not.toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('Confirm that you saved the words.')).toHaveCount(0)
    await next.click()

    const asked = await quiz(dialog)
    await expect(create).toBeEnabled()
    for (const { field } of asked) await expect(field).not.toHaveAttribute('aria-invalid', 'true')
    await create.click()
    for (const { number, field } of asked) {
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(field).toHaveAccessibleDescription(`Error: Enter word #${String(number)}.`)
    }
    await expect(asked[0]!.field).toBeFocused()

    // Typing clears a field's error; a wrong word is named when the form is sent again.
    await asked[0]!.field.fill('zzzz')
    await expect(asked[0]!.field).not.toHaveAttribute('aria-invalid', 'true')
    await asked[1]!.field.fill(words[asked[1]!.number - 1]!)
    await asked[2]!.field.fill(`  ${words[asked[2]!.number - 1]!.toUpperCase()} `)
    await asked[2]!.field.press('Enter')
    await expect(asked[0]!.field).toHaveAccessibleDescription(`Error: That's not word #${String(asked[0]!.number)} of your phrase.`)
    await expect(asked[0]!.field).toBeFocused()
    await expect(asked[1]!.field).not.toHaveAttribute('aria-invalid', 'true')
    await expect(asked[2]!.field).not.toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.wallet-switch')).toContainText('Main wallet')

    // Back keeps the name and the phrase; the confirmation and the answers start over.
    const back = dialog.getByRole('button', { name: 'Back', exact: true })
    await back.click()
    await expect(step(dialog, 2)).toBeVisible()
    await expect(dialog.getByTestId('seed-word')).toHaveCount(0)
    await expect(next).toBeDisabled()
    await back.click()
    await expect(step(dialog, 1)).toBeVisible()
    await expect(name).toHaveValue('Trips')
    await expect(name).toBeFocused()
    await expect(dialog.getByRole('radio', { name: 'New wallet', exact: true })).toBeChecked()
    await toPhraseStep(dialog)
    expect((await showPhrase(dialog)).join(' ') === words.join(' ')).toBe(true)
    await expect(saved).not.toBeChecked()
    await saved.check()
    // A double-click moves one step, and the second click sends nothing.
    await next.dblclick()
    const again = await quiz(dialog)
    for (const { field } of again) {
      await expect(field).toHaveValue('')
      await expect(field).not.toHaveAttribute('aria-invalid', 'true')
    }
    await back.click()
    await back.click()
    await name.fill('')
    await toPhraseStep(dialog)
    await showPhrase(dialog)
    await saved.check()
    await next.click()
    const last = await quiz(dialog)
    for (const { number, field } of last) await field.fill(words[number - 1]!)
    await last[2]!.field.press('Enter')
    await expect(dialog).toHaveCount(0)
    // A wallet left without a name gets one.
    await expect(page.locator('.wallet-switch')).toContainText('New wallet')
    await expect(page.getByRole('button', { name: 'Remove wallet New wallet', exact: true })).toBeVisible()
  } finally { await app.close() }
})

test('a hidden phrase comes back the same, and leaving the form replaces it', async () => {
  const { app, page } = await launch()
  try {
    await importPrimary(page)
    const dialog = await openDialog(page)
    const saved = dialog.getByRole('checkbox', { name: SAVED, exact: true })
    const next = dialog.getByRole('button', { name: 'Continue', exact: true })
    const back = dialog.getByRole('button', { name: 'Back', exact: true })
    await toPhraseStep(dialog)
    const words = await showPhrase(dialog)
    await saved.check()

    // The shown phrase cannot be copied.
    await app.evaluate(({ clipboard }) => clipboard.writeText('public-clipboard-sentinel'))
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('ControlOrMeta+C')
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('public-clipboard-sentinel')

    // Leaving the window hides it and takes back the confirmation.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(dialog.getByTestId('seed-word')).toHaveCount(0)
    await expect(dialog.getByTestId('seed-placeholder')).toHaveCount(0)
    await expect(saved).toHaveCount(0)
    await expect(next).toBeDisabled()
    expect((await showPhrase(dialog)).join(' ') === words.join(' ')).toBe(true)
    await expect(saved).not.toBeChecked()
    await dialog.getByRole('button', { name: 'Hide now', exact: true }).click()
    await expect(dialog.getByTestId('seed-word')).toHaveCount(0)

    // Another wallet type, Cancel and Escape each drop the phrase: the next one is new.
    await back.click()
    await dialog.getByRole('radio', { name: 'Watch-only', exact: true }).click()
    await dialog.getByRole('radio', { name: 'New wallet', exact: true }).click()
    await toPhraseStep(dialog)
    const second = await showPhrase(dialog)
    expect(second.join(' ') === words.join(' ')).toBe(false)
    await back.click()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await openDialog(page)
    await toPhraseStep(dialog)
    const third = await showPhrase(dialog)
    expect(third.join(' ') === second.join(' ')).toBe(false)
    await saved.check()
    await next.click()
    await expect(step(dialog, 3)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await openDialog(page)
    await expect(step(dialog, 1)).toBeVisible()
    await expect(dialog.getByRole('textbox', { name: 'Wallet name', exact: true })).toHaveValue('')
    await toPhraseStep(dialog)
    expect((await showPhrase(dialog)).join(' ') === third.join(' ')).toBe(false)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()

    // Nothing was added along the way.
    await expect(page.getByRole('button', { name: /^Remove wallet / })).toHaveCount(0)

    // In the smallest window the title and the actions stay in view; the body scrolls to the phrase.
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(960, 640) })
    await expect.poll(() => page.evaluate(() => window.innerHeight)).toBeLessThanOrEqual(640)
    await openDialog(page)
    await toPhraseStep(dialog)
    await showPhrase(dialog)
    await expect(dialog.locator('.modal-title')).toBeInViewport({ ratio: 1 })
    await expect(next).toBeInViewport({ ratio: 1 })
    await expect(saved).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByTestId('seed-word').first()).toBeInViewport({ ratio: 1 })
  } finally { await app.close() }
})
