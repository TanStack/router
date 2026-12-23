import { defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'
import packageJson from './package.json'

export default defineConfig({
  plugins: [solid({ solid: { generate: 'ssr' } })],
  test: {
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
  },
})
