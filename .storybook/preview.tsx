import type { Preview } from '@storybook/react-vite'
import { themes } from 'storybook/theming'
import '../src/index.css'
import './preview.css'

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    // The app is dark only; manager.ts sets the same theme for Storybook's own UI.
    docs: { theme: themes.dark },
  },
  decorators: [
    // The app's page: its background, text color and font, and no text selection.
    (Story) => (
      <div className="bg-bg p-6 font-sans text-fg select-none">
        <Story />
      </div>
    ),
  ],
}

export default preview
