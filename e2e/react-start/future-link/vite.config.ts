import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig({
  build: { outDir: process.env.E2E_DIST_DIR ?? 'dist' },
  plugins: [tanstackStart(), viteReact()],
})
