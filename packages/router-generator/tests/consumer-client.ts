/** Generated trees mounted by the real framework and router in Chromium. */
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createLogger, createServer } from 'vite'
import { linkDirectory } from '@tanstack/compiler-test-utils/app-directory'
import { setNodeEnv } from '@tanstack/compiler-test-utils/build-harness'
import { forgetApp, inputsOf } from './consumer-inputs'
import type { Page } from '@tanstack/compiler-test-utils/test'
import type { PluginOption, ViteDevServer } from 'vite'

const nodeModules = path.resolve(import.meta.dirname, '../node_modules')

const prebundled: Record<string, Array<string>> = {
  react: ['react', 'react/jsx-dev-runtime', 'react-dom/client', 'react-dom'],
  solid: ['solid-js', 'solid-js/web'],
  vue: ['vue'],
}

/** A framework's dev server shared by one test file's apps; each render is a new document. */
export type ClientHost = (framework: string) => Promise<ViteDevServer>

export interface ClientPages {
  host: ClientHost
  page: Page
  pageErrors: Array<string>
}

export async function createClientServer(dir: string, framework: string) {
  const root = await mkdtemp(path.join(dir, 'tsr-client-'))
  await linkDirectory(nodeModules, path.join(root, 'node_modules'))
  const plugins: Array<PluginOption> = [
    {
      name: 'generator-consumer:page',
      configureServer(server) {
        server.middlewares.use(async (request, response, next) => {
          if (request.url !== '/__consumer.html') {
            next()
            return
          }
          try {
            response.setHeader('Content-Type', 'text/html')
            response.end(
              await server.transformIndexHtml(
                '/__consumer.html',
                '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="root"></div></body></html>',
              ),
            )
          } catch (error) {
            next(error)
          }
        })
      },
    },
  ]
  if (framework === 'vue') {
    plugins.push((await import('@vitejs/plugin-vue')).default())
  }
  if (framework === 'solid') {
    plugins.push((await import('vite-plugin-solid')).default())
  }
  setNodeEnv('development')
  const server = await createServer({
    root,
    cacheDir: path.join(root, '.vite'),
    configFile: false,
    envDir: false,
    appType: 'custom',
    plugins,
    customLogger: createLogger('silent'),
    // (Vite's own port: `port: 0` would probe a free port, close it and bind
    // it later, and another process can take it meanwhile)
    server: {
      host: '127.0.0.1',
      watch: null,
      fs: { strict: false },
    },
    optimizeDeps: {
      entries: [],
      include: [`@tanstack/${framework}-router`, ...prebundled[framework]!],
    },
  })
  await server.listen()
  return server
}

export async function createClientConsumer(
  { host, page, pageErrors }: ClientPages,
  treeFile: string,
  framework: string,
) {
  const { root } = inputsOf(treeFile)
  await linkDirectory(nodeModules, path.join(root, 'node_modules')).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') {
        throw error
      }
    },
  )
  const entry = path.join(
    path.dirname(treeFile),
    `.consumer-client-${randomUUID()}.tsx`,
  )
  const mount =
    framework === 'react'
      ? `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
const mount = (router, target) => flushSync(() => createRoot(target).render(createElement(runtime.RouterProvider, { router })))`
      : framework === 'vue'
        ? `import { createApp, h, nextTick } from 'vue'
const mount = async (router, target) => {
  createApp({ render: () => h(runtime.RouterProvider, { router }) }).mount(target)
  await nextTick()
}`
        : `import { render, createComponent } from 'solid-js/web'
const mount = (router, target) => render(() => createComponent(runtime.RouterProvider, { router }), target)`
  await writeFile(
    entry,
    `import * as runtime from '@tanstack/${framework}-router'
import { routeTree } from ${JSON.stringify('./' + path.basename(treeFile))}
${mount}
export async function renderAt(url) {
  const router = runtime.createRouter({ routeTree, history: runtime.createMemoryHistory({ initialEntries: [url] }) })
  await router.load()
  await mount(router, document.getElementById('root'))
}
`,
  )
  const server = await host(framework)
  forgetApp(server.environments.client, root)
  const base = server.resolvedUrls!.local[0]!
  return {
    async renderAt(url: string, expectedParagraphs: Array<string>) {
      const moduleUrl = new URL(
        '/@fs/' + entry.replaceAll(path.sep, '/').replace(/^\/+/, ''),
        base,
      ).href
      const errors = pageErrors.length
      await page.goto(new URL('/__consumer.html', base).href)
      // (a string: a function would be serialised as the test runner transformed it)
      await page.evaluate(
        `import(${JSON.stringify(moduleUrl)}).then((module) => module.renderAt(${JSON.stringify(url)}))`,
      )
      await page.waitForFunction(
        (expected) =>
          JSON.stringify(
            [...document.querySelectorAll('#root p')].map(
              (element) => element.textContent,
            ),
          ) === expected,
        JSON.stringify(expectedParagraphs),
        { timeout: 15_000 },
      )
      if (pageErrors.length > errors) {
        throw new Error(pageErrors.slice(errors).join('\n'))
      }
      return page.locator('#root').innerHTML()
    },
    async close() {
      await rm(entry, { force: true })
    },
  }
}
