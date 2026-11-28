// Code-splitter bugs main had in client builds, fixed (oracle/KNOWN-BUGS.md).
import { describe, expect, test } from 'vitest'
import { build, head, routeApp } from '../build-harness'
import type { Bundler } from '@tanstack/compiler-test-utils/build-harness'

describe('route options written in other shapes', () => {
  // Unused code may name a binding its module no longer declares (SPEC G8)
  test.each(
    (['vite', 'rspack', 'webpack'] as const).flatMap((bundler) =>
      [
        `createFileRoute('/')({ ssr: false, component: Page } as any)`,
        `(createFileRoute('/') as any)({ ssr: false, component: Page })`,
      ].map((route) => ({ bundler, route })),
    ),
  )(
    'a route written as $route drops its unused options factory from a production client build ($bundler)',
    async ({ bundler, route }) => {
      const app = await build({
        bundler,
        env: 'client',
        files: routeApp(
          `${head}function Page() {
  return <p>page</p>
}
const makeOptions = () => ({ component: Page, title: 'MARK_MAKE_OPTIONS_END' })
export const Route = ${route}
`,
          { env: 'client' },
        ),
      })
      const run = await app.run(
        `await entry.mount(entry.Route.options.component)`,
      )
      expect({
        makeOptions: app.where('MARK_MAKE_OPTIONS_END'),
        html: run.html,
      }).toEqual({
        makeOptions: 'nowhere',
        html: '<div id="root"><p>page</p></div>',
      })
    },
  )
})

describe('code that reads a split binding', () => {
  async function mountUnusedReader(bundler: Bundler) {
    const app = await build({
      bundler,
      env: 'client',
      files: routeApp(
        `${head}function Page() {
  return <p>MARK_PAGE</p>
}
const opts = { component: Page }
export const Route = createFileRoute('/')({ component: Page })
`,
        { env: 'client' },
      ),
    })
    const run = await app.run(
      `await entry.mount(entry.Route.options.component)`,
    )
    return run.html
  }

  // main: the route module keeps the object but loses `Page` ("Page is not
  // defined" on load)
  test.each(['vite', 'rspack', 'webpack'] as const)(
    'a split component that an unused object names renders (%s)',
    async (bundler) => {
      expect(await mountUnusedReader(bundler)).toContain('<p>MARK_PAGE</p>')
    },
  )
})
