import type { Preview } from '@storybook/react-vite'
import { Suspense } from 'react'
import { themes } from 'storybook/theming'
import '../src/index.css'
import './preview.css'

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    // Dark or light with the system setting, like the app; manager.ts sets the same for Storybook's own UI.
    docs: { theme: themes.normal },
  },
  decorators: [
    // The app's page: its background, text color and font, and no text selection.
    // A story that suspends shows the fallback; a screenshot test waits until `story-loading` is gone.
    (Story) => (
      <div className="bg-bg p-6 font-sans text-fg select-none">
        <Suspense
          fallback={
            <p data-testid="story-loading" className="text-fg-muted">
              Loading story…
            </p>
          }
        >
          <Story />
        </Suspense>
      </div>
    ),
  ],
}

export default preview
