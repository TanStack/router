import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'

const config = defineConfig({
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    environment: 'jsdom',
    typecheck: { enabled: true },
    // Type tests import the package by name; resolve it to the source, not to dist
    alias: [
      {
        find: new RegExp(`^${packageJson.name}$`),
        replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      },
    ],
    setupFiles: ['./tests/jest-dom.setup.ts'],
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
