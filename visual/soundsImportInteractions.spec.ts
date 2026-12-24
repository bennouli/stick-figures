import { expect, test } from '@playwright/test'
import { openStory, snapshot } from './story.ts'

test('import: another sound for a drum, and the focus back on it', async ({ page }) => {
  await openStory(page, 'sounds-soundsdialog--drums')
  const splash = page.getByRole('button', { name: /^Splash/ })
  await splash.click()
  const sounds = page.getByRole('dialog', { name: 'Sound for Splash' })
  await expect(sounds.getByRole('radio')).toHaveCount(12)
  await sounds.getByRole('radio', { name: 'Cowbell' }).click()
  await snapshot(page, 'interaction-import--sound-for-a-drum')

  // A finger needs 44 px.
  for (const target of await sounds.getByRole('button', { name: /^Hear/ }).all()) {
    const box = await target.boundingBox()
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44)
  }

  await sounds.getByRole('button', { name: 'Done' }).click()
  await expect(splash).toBeFocused()
  await expect(splash).toHaveText('SplashCowbell')
})

test('removing a sound set asks first', async ({ page }) => {
  await openStory(page, 'sounds-soundsdialog--imported')
  await page.getByRole('button', { name: 'Remove Practice room' }).click()
  await expect(page.getByRole('alertdialog', { name: 'Remove “Practice room”?' })).toBeVisible()
  await snapshot(page, 'interaction-import--remove')
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByRole('radio', { name: /Big Rusty Drums/ })).toBeFocused()
  await expect(page.getByRole('radio', { name: 'Practice room' })).toHaveCount(0)
})
