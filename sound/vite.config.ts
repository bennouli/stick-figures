import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

/** Bundles the pages of the sound tests with the app's own modules. No part of the app: its build does not know them. */
export default defineConfig({
  root: path('./page'),
  resolve: { alias: { '@': path('../src') } },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: path('../sound-static'),
    emptyOutDir: true,
    rollupOptions: { input: [path('./page/index.html'), path('./page/spaceBar.html')] },
  },
})
