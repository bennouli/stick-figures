import type { StorybookConfig } from '@storybook/react-vite'
import type { PluginOption } from 'vite'

/**
 * Plugins of vite.config.ts that are about the deployed app, by the start of their names. Storybook builds with
 * that config: the PWA plugin would give it a service worker and a manifest, the Cloudflare plugin a Worker.
 */
const notForStorybook = ['vite-plugin-pwa', 'vite-plugin-cloudflare']

async function withoutAppOnlyPlugins(option: PluginOption): Promise<PluginOption> {
  const resolved = await option
  if (Array.isArray(resolved)) return Promise.all(resolved.map(withoutAppOnlyPlugins))
  const appOnly = resolved && 'name' in resolved && notForStorybook.some((start) => resolved.name.startsWith(start))
  return appOnly ? false : resolved
}

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true },
  viteFinal: async (config) => ({
    ...config,
    plugins: await Promise.all((config.plugins ?? []).map(withoutAppOnlyPlugins)),
  }),
}

export default config
