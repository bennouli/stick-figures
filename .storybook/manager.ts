import { addons } from 'storybook/manager-api'
import { themes } from 'storybook/theming'

// Dark or light with the system setting, like the app.
addons.setConfig({ theme: themes.normal })
