import { expect, type Page } from '@playwright/test'

/** "Now" in every story, so that a date on screen does not move between runs. */
const NOW = new Date('2026-01-01T12:00:00Z')

/**
 * The app's UI font is the system's (--font-sans), so it differs per machine. The default one in the
 * Playwright image has a single weight, which would hide every change of font weight. Liberation Sans is in
 * the image with a regular and a bold cut.
 */
const TEST_FONT = `:root { --font-sans: 'Liberation Sans', sans-serif; }`

const pageErrors = new WeakMap<Page, string[]>()

/** Opens one story alone, as Storybook's iframe renders it, and waits until it has rendered. */
export async function openStory(page: Page, id: string) {
  const errors: string[] = []
  pageErrors.set(page, errors)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  await page.clock.setFixedTime(NOW)
  // Before the page's own scripts: a story that measures itself as it mounts must see the font it is shot in.
  await page.addInitScript((css) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }, TEST_FONT)
  await page.goto(`/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`)
  await expectFinishedStory(page)
}

/**
 * Fails unless the page shows a finished story: rendered without an error, not suspended, nothing still
 * loading. A widget that draws later (a canvas, a score) says so with aria-busy="true" until it is done.
 */
async function expectFinishedStory(page: Page) {
  // Storybook sets this class once the story has rendered; an error or a missing story sets another.
  await expect(page.locator('body'), 'Storybook did not render the story').toHaveClass(/(^|\s)sb-show-main(\s|$)/)
  await expect(page.locator('#storybook-root > *').first(), 'the story root is empty').toBeAttached()
  // The fallback of the Suspense boundary in .storybook/preview.tsx.
  await expect(page.getByTestId('story-loading'), 'the story is still suspended').toHaveCount(0)
  await expect(page.locator('[aria-busy="true"]'), 'a widget is still busy').toHaveCount(0)
  await page.waitForFunction(async () => {
    await document.fonts.ready
    return [...document.images].every((image) => image.complete && image.naturalWidth > 0)
  })
  expect(pageErrors.get(page) ?? [], 'page errors and failed requests').toEqual([])
}

/**
 * Compares the full page with the baseline `<name>-<project>.png`. Call it only once the state the name
 * promises is in the DOM, asserted by the test.
 */
export async function snapshot(page: Page, name: string) {
  await expectFinishedStory(page)
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true })
}

/** The sweep's step: a story in the state it renders in, under its id. */
export async function captureStory(page: Page, id: string) {
  await openStory(page, id)
  await snapshot(page, id)
}
