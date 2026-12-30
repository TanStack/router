import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { tanstackStart } from '@tanstack/react-start/plugin/rsbuild'

export default defineConfig({
  plugins: [pluginReact(), tanstackStart()],
  output: {
    distPath: {
      root: process.env.E2E_DIST_DIR ?? 'dist',
    },
  },
})
