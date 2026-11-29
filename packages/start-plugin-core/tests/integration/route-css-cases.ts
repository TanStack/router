/**
 * The CSS a route imports in a real page of a React Start app, per bundler, on
 * its dev server and in a production build: read at `/`, after a client-side
 * navigation to the route, and after a reload there.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { openTestPage } from '../test-page'
import { buildStartShared } from '../build-harness'
import { startDevServerShared } from '../dev-server'
import { startRsbuildStartDevServerShared } from '../rsbuild-dev-server'
import { createStartHost } from '../start-host'
import { reactApp } from './hydrate-dev-edits'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { RsbuildConfig } from '@rsbuild/core'
import type { StartBundler } from '../build-harness'

const head = `import { createFileRoute, notFound } from '@tanstack/react-router'\n`

const pageModule = (name: string) => `import './${name}.css'
import { Shared } from './shared'
export function Page() {
  return <p>${name} page <Shared /></p>
}
`

const routes: Record<
  string,
  { options: string; shows?: string; sharesWith?: string }
> = {
  'shows-component': {
    options: `component: () => <p>component page</p>`,
    shows: 'component page',
  },
  'shows-error': {
    options: `loader: () => {
    throw new Error('MARK_LOADER_ERROR')
  },
  errorComponent: () => <p>error page</p>`,
    shows: 'error page',
  },
  'shows-not-found': {
    options: `loader: () => {
    throw notFound()
  },
  notFoundComponent: () => <p>not found page</p>`,
    shows: 'not found page',
  },
  'shows-pending': {
    options: `loader: () => new Promise(() => {}),
  pendingMs: 0,
  pendingComponent: () => <p>pending page</p>`,
    shows: 'pending page',
  },
  'shows-nothing': { options: '' },
  'shares-module-a': {
    options: `component: Page`,
    shows: 'shares-module-a page',
    sharesWith: 'shares-module-c',
  },
  'shares-module-c': {
    options: `component: Page`,
    shows: 'shares-module-c page',
    sharesWith: 'shares-module-a',
  },
}

const color = 'rgb(1, 2, 3)'

const files: Record<string, string> = {
  'src/routes/__root.tsx': `import { HeadContent, Link, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
const names = ${JSON.stringify(Object.keys(routes))}
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <nav>{names.map((name) => <Link key={name} to={'/' + name}>{name}</Link>)}</nav>
        <div id="app"><Outlet /></div>
        {names.map((name) => <span key={name} data-probe={name} className={name + '-marker'}>probe</span>)}
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/index.tsx': `${head}export const Route = createFileRoute('/')({ component: () => <p>home</p> })\n`,
  'src/pages/shared.tsx': `import { Widget } from './widget'
export function Shared() {
  return <Widget />
}
`,
  'src/pages/widget.tsx': `export function Widget() {
  return <em>widget</em>
}
`,
  ...Object.fromEntries(
    Object.entries(routes).flatMap(([name, { options, sharesWith }]) => {
      const css = `.${name}-marker { color: ${color}; }\n`
      return sharesWith
        ? [
            [
              `src/routes/${name}.tsx`,
              `${head}import { Page } from '../pages/${name}'
export const Route = createFileRoute('/${name}')({
  ${options}
})
`,
            ],
            [`src/pages/${name}.tsx`, pageModule(name)],
            [`src/pages/${name}.css`, css],
          ]
        : [
            [
              `src/routes/${name}.tsx`,
              `${head}import './${name}.css'
export const Route = createFileRoute('/${name}')({
  ${options}
})
`,
            ],
            [`src/routes/${name}.css`, css],
          ]
    }),
  ),
}

export const rsbuildEntries = {
  'src/client.tsx': `import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, <StartClient />)
`,
  'src/server.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
  'src/router.ts': reactApp['src/router.ts'],
}

const rsbuildConfig = {
  splitChunks: {
    cacheGroups: {
      shared: {
        name: 'shared',
        test: /[\\/]src[\\/]pages[\\/]shared\./,
        chunks: 'async',
        enforce: true,
      },
    },
  },
} satisfies RsbuildConfig

const probeColor = (page: BrowserPage, name: string) =>
  page.page
    .locator(`[data-probe="${name}"]`)
    .evaluate((element) => getComputedStyle(element).color)

const bundlerName = { vite: 'Vite', rsbuild: 'Rsbuild' } as const

export function routeCssSuite(
  bundler: StartBundler,
  failsOn: Record<'dev' | 'build', Array<string>>,
) {
  describe.each(['dev', 'build'] as const)(
    `${bundlerName[bundler]} %s`,
    (mode) => {
      let url: string
      const opening = closeAfterAll()
      beforeAll(async () => {
        const opened = await opening(async () =>
          bundler === 'vite'
            ? mode === 'dev'
              ? startDevServerShared({
                  browser: true,
                  files: { ...reactApp, ...files },
                })
              : createStartHost({ serve: false, files })
            : mode === 'dev'
              ? startRsbuildStartDevServerShared({
                  browser: true,
                  config: {
                    ...rsbuildConfig,
                    tools: { htmlPlugin: false },
                  },
                  files: { ...rsbuildEntries, ...files },
                })
              : buildStartShared({
                  bundler,
                  rsbuildConfig,
                  files: { ...rsbuildEntries, ...files },
                }),
        )
        url = 'preview' in opened ? (await opened.preview()).url : opened.url!
      }, 60_000)

      const openHome = async () => {
        const page = await openTestPage(new URL('/', url).href)
        await page.waitForText('hydrated', {
          selector: '[data-testid=hydrated]',
        })
        await page.page.waitForLoadState('networkidle')
        return page
      }

      // SPEC J2.22
      for (const name of Object.keys(routes)) {
        ;(failsOn[mode].includes(name) ? test.fails : test)(
          `the CSS of the /${name} route does not apply at /`,
          async () => {
            const page = await openHome()
            expect(await probeColor(page, name)).not.toBe(color)
          },
        )

        test(`the CSS of the /${name} route applies once the route matches`, async () => {
          const page = await openHome()
          await page.page.locator(`nav a[href="/${name}"]`).click()
          await page.page.waitForURL(new URL(`/${name}`, url).href)
          const { shows, sharesWith } = routes[name]!
          const expectRouteCss = async (at: string) => {
            if (shows !== undefined) {
              await page.waitForText(shows, { selector: '#app' })
            }
            await expect
              .poll(() => probeColor(page, name), { timeout: 5_000 })
              .toBe(color)
            if (sharesWith !== undefined) {
              expect(
                await probeColor(page, sharesWith),
                `/${sharesWith} ${at}`,
              ).not.toBe(color)
            }
          }
          if (sharesWith !== undefined) {
            await page.page.waitForLoadState('networkidle')
          }
          await expectRouteCss('after the navigation')
          if (sharesWith !== undefined) {
            await page.page.reload()
            await expectRouteCss('after a reload')
          }
        })
      }
    },
  )
}
