// An Rsbuild worker importing the route tree gets the client's tree: pages, not server-only routes.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildEntries } from '../route-css-cases'
import { workerPlugin } from './worker-plugin'

describe('rsbuild build: a worker that imports the route tree', () => {
  test("the worker's tree has the page and not the server-only route", async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        ...rsbuildEntries,
        'src/routes/__root.tsx': documentRootFile,
        'src/label.ts': `export const label = 'MARK_LABEL'\n`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { label } from '../label'
export const Route = createFileRoute('/')({
  component: () => <p>{label}MARK_ONE</p>,
})
`,
        'src/routes/public-page.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/public-page')({ component: () => <p>MARK_PUBLIC</p> })
`,
        'src/routes/handler-only.ts': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/handler-only')({
  server: { handlers: { GET: () => new Response('MARK_HANDLER') } },
})
`,
        'src/worker.ts': `import { routeTree } from './routeTree.gen'
self.onmessage = () => self.postMessage(String(routeTree))
`,
      },
      rsbuildConfig: {
        environments: {
          client: { tools: { rspack: { plugins: [workerPlugin] } } },
        },
      },
    })
    const worker = fs.readFileSync(
      path.join(build.client.outDir, 'worker.js'),
      'utf8',
    )
    expect(worker).toContain('/public-page')
    expect(worker).not.toContain('/handler-only')
  }, 180_000)
})
