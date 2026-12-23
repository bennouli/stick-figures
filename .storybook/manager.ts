import { addons } from 'storybook/manager-api'
import { themes } from 'storybook/theming'

// The app is dark only.
addons.setConfig({ theme: themes.dark })
