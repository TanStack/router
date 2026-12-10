import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  build: { outDir: process.env.E2E_DIST_DIR ?? 'dist' },
  server: { port: 3000 },
  plugins: [tanstackStart(), viteReact()],
})
