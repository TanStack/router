import { defineConfig } from 'vitest/config'
import vueJsx from '@vitejs/plugin-vue-jsx'
import packageJson from './package.json'

export default defineConfig({
  plugins: [vueJsx()],
  test: {
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
  },
})
