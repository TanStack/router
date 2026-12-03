/**
 * Full-bundle dev (`bundledDev`): the dev styles endpoint gives a route's
 * stylesheet, read from the bundled client's graph, also for a route file
 * that is a symlink (the graph has the link's target, or the link itself
 * under `resolve.preserveSymlinks`).
 */
import react from '@vitejs/plugin-react'
import { expect, test } from 'vitest'
import { startDevServer } from '../dev-server'
import { routerFile } from './start-compose-app'

const route = `import { createFileRoute } from '@tanstack/react-router'
import { Page } from '../Page'
export const Route = createFileRoute('/alpha')({ component: Page })
`

test.for([
  { linked: false, preserveSymlinks: false },
  { linked: true, preserveSymlinks: false },
  { linked: true, preserveSymlinks: true },
])(
  'the dev styles of a route hold its stylesheet (route file symlinked: $linked, preserveSymlinks: $preserveSymlinks)',
  async ({ linked, preserveSymlinks }) => {
    const server = await startDevServer({
      start: {},
      config: { resolve: { preserveSymlinks } },
      plugins: [react()],
      listen: true,
      bundledDev: { entry: 'harness/client-entry.ts' },
      files: {
        'harness/client-entry.ts': `export { getRouter } from '../src/router'\n`,
        'src/router.ts': routerFile,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => null })
`,
        [linked ? 'src/linked/alpha.tsx' : 'src/routes/alpha.tsx']: route,
        'src/Page.tsx': `import './page.css'
export const Page = () => <p className="alpha">MARK_ALPHA</p>
`,
        'src/page.css': `.alpha { color: rgb(1, 2, 3); }\n`,
      },
      symlinks: linked
        ? { 'src/routes/alpha.tsx': 'src/linked/alpha.tsx' }
        : {},
    })
    await server.clientBundle()
    const response = await fetch(
      new URL('/@tanstack-start/styles.css?routes=/alpha', server.url),
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toMatch(/rgb\(1,\s*2,\s*3\)/)
  },
)
