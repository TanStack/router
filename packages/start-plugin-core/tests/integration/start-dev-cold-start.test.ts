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
import { apps as routeErrorApps } from './route-error-apps'
import { reactApp, solidApp } from './hydrate-dev-edits'
import { startEntryFiles } from './start-compose-app'
import type { StartDevServerOptions } from '../dev-server'

const apps: Record<
  'react' | 'solid' | 'vue',
  Pick<StartDevServerOptions, 'framework' | 'plugins' | 'files'>
> = {
  react: {
    framework: 'react',
    plugins: [react()],
    files: {
      ...startEntryFiles,
      'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/hmr-sync.ts': hmrSyncModule,
      'src/routes/__root.tsx': reactApp['src/routes/__root.tsx'],
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
    },
  },
  solid: {
    framework: 'solid',
    plugins: [solid({ ssr: true })],
    files: {
      'harness/client-entry.ts': solidApp['harness/client-entry.ts'],
      'harness/server-entry.ts': `export { default } from '@tanstack/solid-start/server-entry'\n`,
      'src/router.ts': `import { createRouter } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/hmr-sync.ts': hmrSyncModule,
      'src/routes/__root.tsx': solidApp['src/routes/__root.tsx'],
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/solid-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
    },
  },
  vue: {
    framework: 'vue',
    plugins: [vue(), vueJsx()],
    files: {
      'harness/client-entry.ts':
        routeErrorApps.vue.files['harness/client-entry.ts']!,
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
