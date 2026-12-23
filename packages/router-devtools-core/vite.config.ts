import { defineConfig } from 'vitest/config'
import solid from '@solidjs/vite-plugin'
import packageJson from './package.json'

export default defineConfig({
  plugins: [solid()],
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    environment: 'jsdom',
    typecheck: { enabled: true },
    setupFiles: [],
    server: {
      deps: {
        inline: [/solid-js/, /@solidjs/],
      },
    },
  },
})
