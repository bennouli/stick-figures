import fs from 'node:fs'
import { test } from '@playwright/test'
import { captureStory } from './story.ts'

/**
 * The sweep: one test per story in the built Storybook, in the state the story renders in. Nobody keeps a
 * list; a new story is a new test. The title is the story's id, so `-g ui-modal` runs one component's.
 */

interface IndexEntry {
  id: string
  type: 'story' | 'docs'
}

// Read from disk while Playwright collects the tests: a request would come too late to define any.
const indexFile = new URL('../storybook-static/index.json', import.meta.url)
if (!fs.existsSync(indexFile)) throw new Error('storybook-static/index.json is missing. Run `npm run build-storybook` first.')
const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { entries: Record<string, IndexEntry> }
const stories = Object.values(index.entries).filter((entry) => entry.type === 'story')

for (const story of stories) {
  test(story.id, async ({ page }) => {
    await captureStory(page, story.id)
  })
}
