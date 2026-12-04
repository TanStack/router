/**
 * Build work guard (it counts what a compiler asks, which a correct compiler
 * need not ask the same way): a split route's modules ask the bundler's
 * resolver nothing their file asked already. An import of a split module
 * reaches a Vite plugin's `resolveId` once, the bundler's own resolution;
 * the compiler reads its file's answer.
 */
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  pageEntries,
  rootDocument,
  routerFile,
  startPageEntries,
} from '../start-compose-app'
import type { Plugin } from 'vite'

test('Vite build: an import of a split route module reaches resolveId once', async () => {
  const asked = new Map<string, number>()
  const counter: Plugin = {
    name: 'count-lib-resolutions',
    enforce: 'pre',
    resolveId(source, importer) {
      if (
        this.environment.name === 'client' &&
        source === '../lib' &&
        importer?.includes('?tsr-split=')
      ) {
        const from = importer.slice(importer.lastIndexOf('/') + 1)
        asked.set(from, (asked.get(from) ?? 0) + 1)
      }
      return null
    },
  }
  await buildStart({
    viteConfig: { plugins: [counter] },
    files: {
      ...startPageEntries,
      'src/routes/__root.tsx': rootDocument(['/alpha']),
      'src/routes/alpha.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Page } from '../lib'
export const Route = createFileRoute('/alpha')({ component: Page })
`,
      'src/lib.tsx': `export const Page = () => <p>MARK_ALPHA</p>\n`,
      'src/router.ts': routerFile,
      ...pageEntries,
    },
    entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
  })
  expect(Object.fromEntries(asked)).toEqual({
    'alpha.tsx?tsr-split=component': 1,
  })
})
