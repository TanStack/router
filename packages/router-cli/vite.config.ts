import { defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'

const config = defineConfig({
  define: {
    __TSR_VERSION__: JSON.stringify(packageJson.version),
  },
  test: {
    name: '@tanstack/router-cli',
    environment: 'node',
    watch: false,
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    tsconfigPath: './tsconfig.build.json',
    entry: './src/index.ts',
    srcDir: './src',
  }),
)
