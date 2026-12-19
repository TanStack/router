import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

export default defineConfig({
  plugins: [
    {
      name: 'legacy-link-control',
      config({ define }) {
        if (define?.__LINK_CASE__?.includes('preload-legacy')) {
          return {
            resolve: {
              alias: {
                '../productLink': fileURLToPath(
                  new URL('./src/legacyLink.tsx', import.meta.url),
                ),
              },
            },
          }
        }
        return
      },
    },
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      codeSplittingOptions: {
        defaultBehavior: [['loader'], ['component']],
      },
    }),
    react(),
  ],
})
