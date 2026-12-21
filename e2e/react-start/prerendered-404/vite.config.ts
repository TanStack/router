import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: { tsconfigPaths: true },
  plugins: [
    tanstackStart({
      prerender: { enabled: true, autoSubfolderIndex: false },
      pages: [{ path: '/404' }],
    }),
    viteReact(),
  ],
})
