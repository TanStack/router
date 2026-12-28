import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { vmProjects } from '../../scripts/vitest-projects.js'
import packageJson from './package.json'

export default defineConfig({
  plugins: [react()],
  // Add 'development' condition for tests to resolve @tanstack/router-core/isServer
  // to the development export (isServer = undefined) instead of node (isServer = true)
  ...(process.env.VITEST && {
    resolve: {
      conditions: ['development'],
    },
  }),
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
        replacement: fileURLToPath(new URL('./src/index.tsx', import.meta.url)),
      },
    ],
    setupFiles: ['./tests/jest-dom.setup.ts', './tests/setupTests.tsx'],
    ...vmProjects(fileURLToPath(new URL('./tests', import.meta.url))),
  },
})
