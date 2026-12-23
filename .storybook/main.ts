import type { StorybookConfig } from '@storybook/react-vite'
import type { PluginOption } from 'vite'

/** Storybook builds with vite.config.ts; the PWA plugin would give it a service worker and a manifest. */
async function withoutPwa(option: PluginOption): Promise<PluginOption> {
  const resolved = await option
  if (Array.isArray(resolved)) return Promise.all(resolved.map(withoutPwa))
  return resolved && 'name' in resolved && resolved.name.startsWith('vite-plugin-pwa') ? false : resolved
}

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true },
  viteFinal: async (config) => ({ ...config, plugins: await Promise.all((config.plugins ?? []).map(withoutPwa)) }),
}

export default config
