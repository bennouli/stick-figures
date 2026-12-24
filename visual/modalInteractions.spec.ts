import { expect, test } from '@playwright/test'
import { openStory, snapshot } from './story.ts'

// The sweep sees each story as it first renders. These drive a story into the states that come after.
// Baseline names start with `interaction-`, which no story id does.

test('modal: opened from its trigger, closed with Escape', async ({ page }) => {
  await openStory(page, 'ui-modal--starts-closed')
  const trigger = page.getByRole('button', { name: 'Open modal' })
  await trigger.click()

  await expect(page.getByRole('dialog', { name: 'Exercise settings' })).toBeFocused()
  await snapshot(page, 'interaction-modal--opened')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await snapshot(page, 'interaction-modal--closed-with-escape')
})
