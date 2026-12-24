import { expect, test } from '@playwright/test'
import { openStory, snapshot } from './story.ts'

test('playback settings: opened, scrolled to the end, and the Sounds dialog opened from there', async ({ page }) => {
  await openStory(page, 'playback-playbacksettingspopover--every-drum')
  await page.getByRole('button', { name: 'Playback settings, some drums are muted' }).click()
  const settings = page.getByRole('dialog', { name: 'Playback settings' })
  await expect(settings.getByRole('switch')).toHaveCount(14)
  await expect(settings.getByRole('slider', { name: 'Drum volume' })).toHaveValue('40')
  await expect(settings).toBeInViewport({ ratio: 1 })
  await snapshot(page, 'interaction-playback-settings--opened')

  const sounds = settings.getByRole('button', { name: /^Sounds/ })
  await sounds.scrollIntoViewIfNeeded()
  await expect(sounds).toBeInViewport({ ratio: 1 })
  await snapshot(page, 'interaction-playback-settings--scrolled-to-the-end')

  await sounds.click()
  await expect(settings).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Sounds' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Playback settings/ })).toBeFocused()
})
