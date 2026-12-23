import { defineConfig } from 'vitest/config'
import vueJsx from '@vitejs/plugin-vue-jsx'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vueJsx()] as ViteUserConfig['plugins'],
  test: {
    typecheck: { enabled: true },
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
  },
})
