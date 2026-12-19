import { fileURLToPath } from 'node:url'
import type { UserConfig } from 'vite'

export function linkBuild(mode: string): UserConfig {
  if (mode === 'active' || mode === 'plain') {
    return { build: { outDir: `dist/${mode}` } }
  }
  return {
    resolve: {
      alias: [
        {
          find: /^.*\/react\/linkVariants$/,
          replacement: fileURLToPath(
            new URL('./legacyLinks.ts', import.meta.url),
          ),
        },
      ],
    },
  }
}
