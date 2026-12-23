import { expect, test } from '@playwright/test'
import { openStory, snapshot } from './story.ts'

test('popover: opened from its trigger, closed by a click outside', async ({ page }) => {
  await openStory(page, 'ui-popover--starts-closed')
  const trigger = page.getByRole('button', { name: 'Subdivision' })
  await trigger.click()

  await expect(page.getByRole('menu', { name: 'Subdivision' })).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await snapshot(page, 'interaction-popover--opened')

  await page.mouse.click(2, 2)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await snapshot(page, 'interaction-popover--closed-by-outside-click')
})
