import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'

export default defineConfig({
  server: {
    port: 3000,
  },
  build: {
    outDir: process.env.E2E_DIST_DIR ?? 'dist',
  },
  plugins: [tanstackStart()],
})
