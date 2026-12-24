import { expect, type Locator, type Page, test } from '@playwright/test'

/** What the presses have done since the page was opened. */
const counts = async (page: Page) => JSON.parse(await page.getByRole('status').innerText()) as Record<'play' | 'stop' | 'next' | 'click' | 'countIn', number>

/**
 * Moves the focus on with the keyboard until it is there. Safari steps over buttons and links with Tab alone, and
 * takes them with Alt, unless its settings say otherwise.
 */
async function tabTo(page: Page, target: Locator, browserName: string) {
  for (let presses = 0; presses < 10; presses++) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
  }
  await expect(target).toBeFocused()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/spaceBar.html')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
})

for (const [what, role, name] of [
  ['next', 'button', 'Next'],
  ['click', 'button', 'Click'],
  ['countIn', 'switch', 'Count-in'],
] as const) {
  test(`Space plays and stops after a click on ${name}, which it does not press again (rule P10)`, async ({ page }) => {
    await page.getByRole(role, { name }).click()
    for (const [play, stop] of [[1, 0], [1, 1], [2, 1]]) {
      await page.keyboard.press('Space')
      expect(await counts(page)).toMatchObject({ play, stop, [what]: 1 })
    }
  })

  test(`Space presses ${name} when it was reached with the keyboard (rule P10)`, async ({ page, browserName }) => {
    await tabTo(page, page.getByRole(role, { name }), browserName)
    for (const presses of [1, 2]) {
      await page.keyboard.press('Space')
      expect(await counts(page)).toMatchObject({ play: 0, stop: 0, [what]: presses })
    }
  })
}

test('Space after a click on Play stops, once, and plays again (rule P10)', async ({ page }) => {
  await page.getByRole('button', { name: 'Play' }).click()
  expect(await counts(page)).toMatchObject({ play: 1, stop: 0 })
  await page.keyboard.press('Space')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 1 })
  await page.keyboard.press('Space')
  expect(await counts(page)).toMatchObject({ play: 2, stop: 1 })
})

test('Play that was reached with the keyboard is pressed by Space, once each time (rule P10)', async ({ page, browserName }) => {
  await tabTo(page, page.getByRole('button', { name: 'Play' }), browserName)
  await page.keyboard.press('Space')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 0 })
  await page.keyboard.press('Space')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 1 })
})

test('Space held down after a click on Next is one press (rule P10)', async ({ page }) => {
  await page.getByRole('button', { name: 'Next' }).click()
  for (let repeats = 0; repeats < 4; repeats++) await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 0, next: 1 })
})

test('Space plays after a click on a link, and writes in a field (rule P10)', async ({ page }) => {
  await page.getByRole('link').click()
  await page.keyboard.press('Space')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 0 })
  const field = page.getByRole('textbox')
  await field.click()
  await page.keyboard.press('Space')
  await expect(field).toHaveValue(' ')
  expect(await counts(page)).toMatchObject({ play: 1, stop: 0 })
})
