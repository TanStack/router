/**
 * A Start app's first page load on a cold Vite dependency cache hydrates in the
 * document it first loaded: one document, hydrated.
 */
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import react from '@vitejs/plugin-react'
import solid from 'vite-plugin-solid'
import { describe, expect, test } from 'vitest'
import {
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import type { StartDevServerOptions } from '../dev-server'

const apps: Record<
  'react' | 'solid' | 'vue',
  Pick<StartDevServerOptions, 'framework' | 'plugins' | 'files'>
> = {
  react: {
    framework: 'react',
    plugins: [react()],
    files: {
      'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
      'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
      'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/hmr-sync.ts': hmrSyncModule,
      'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
    },
  },
  solid: {
    framework: 'solid',
    plugins: [solid({ ssr: true })],
    files: {
      'harness/client-entry.ts': `import { createComponent, hydrate } from 'solid-js/web'
import { StartClient, hydrateStart } from '@tanstack/solid-start/client'
hydrateStart().then((router) => {
  hydrate(() => createComponent(StartClient, { router }), document)
})
`,
      'harness/server-entry.ts': `export { default } from '@tanstack/solid-start/server-entry'\n`,
      'src/router.ts': `import { createRouter } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/hmr-sync.ts': hmrSyncModule,
      'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/solid-router'
import { HydrationScript } from 'solid-js/web'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated() ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/solid-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
    },
  },
  vue: {
    framework: 'vue',
    plugins: [vue(), vueJsx()],
    files: {
      'harness/client-entry.ts': `import { createSSRApp } from 'vue'
import { StartClient, hydrateStart } from '@tanstack/vue-start/client'
hydrateStart().then((router) => {
  createSSRApp(StartClient, { router }).mount('#__app')
})
`,
      'harness/server-entry.ts': `export { default } from '@tanstack/vue-start/server-entry'\n`,
      'src/router.ts': `import { createRouter } from '@tanstack/vue-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/hmr-sync.ts': hmrSyncModule,
      'src/routes/__root.tsx': `import { defineComponent, onMounted, ref } from 'vue'
import { Body, HeadContent, Html, Outlet, Scripts, createRootRoute } from '@tanstack/vue-router'
const Root = defineComponent({
  setup() {
    const hydrated = ref(false)
    onMounted(() => {
      hydrated.value = true
    })
    return () => (
      <Html>
        <head>
          <HeadContent />
        </head>
        <Body>
          <div id="app"><Outlet /></div>
          <span data-testid="hydrated">{hydrated.value ? 'hydrated' : 'hydrating'}</span>
          <Scripts />
        </Body>
      </Html>
    )
  },
})
export const Route = createRootRoute({ component: Root })
`,
      'src/routes/index.tsx': `import { defineComponent } from 'vue'
import { createFileRoute } from '@tanstack/vue-router'
const Page = defineComponent({ setup: () => () => <p>MARK_PAGE</p> })
export const Route = createFileRoute('/')({ component: Page })
`,
    },
  },
}

describe('Vite dev: the first page load on a cold dependency cache', () => {
  test.each(['react', 'solid', 'vue'] as const)(
    '%s: the page hydrates in the document it first loaded',
    async (framework) => {
      const server = await startDevServer({
        ...apps[framework],
        start: {},
        browser: true,
      })
      const browser = await openTestPage(new URL('/', server.url).href)
      const inFlight = trackRequests(browser)
      await browser.waitForText('MARK_PAGE', { selector: '#app' })
      await browser.waitForText('hydrated', {
        selector: '[data-testid=hydrated]',
      })
      await settlePage(server, browser, inFlight)
      expect(browser.loads()).toBe(1)
      expect(browser.errors).toEqual([])
    },
  )
})
