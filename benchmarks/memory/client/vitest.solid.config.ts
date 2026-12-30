import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    watch: false,
    fileParallelism: false,
    // Vitest hides the printed results from coding agents by default.
    silent: false,
    projects: ['./scenarios/*/solid/vite.config.ts'],
  },
})
