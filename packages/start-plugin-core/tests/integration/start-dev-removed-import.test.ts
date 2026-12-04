/**
 * A file a route reads, deleted and restored on Start's Vite dev server, in a
 * real React and Solid page: the deletion and the return each rebuild the route
 * and update the page, and later edits apply in place. On Solid the return
 * reloads once (solid-router's `reloadOnRecover`; main too).
 */
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { apps } from './route-error-apps'
import type { Framework } from './route-error-apps'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

const route = (framework: Framework, shape: 'kept' | 'erased', step: number) =>
  shape === 'kept'
    ? `import { createFileRoute } from '@tanstack/${framework}-router'
import { base, label } from '../dep'
const fn = base.handler(async () => 'x')
export const Route = createFileRoute('/')({ ssr: false, component: Home })
function Home() {
  void fn
  return <p data-probe="home">{label + ' step-${step}'}</p>
}
`
    : `import { createFileRoute } from '@tanstack/${framework}-router'
import { createServerFn } from '@tanstack/${framework}-start'
import { label } from '../dep'
const fn = createServerFn().handler(async () => label)
export const Route = createFileRoute('/')({ ssr: false, component: Home })
function Home() {
  void fn
  return <p data-probe="home">{'home step-${step}'}</p>
}
`
const dep = (framework: Framework, label: string) =>
  `import { createServerFn } from '@tanstack/${framework}-start'
export const base = createServerFn()
export const label = '${label}'
`

const open = async (framework: 'react' | 'solid', shape: 'kept' | 'erased') => {
  const app = apps[framework]
  const server = await startDevServer({
    ...app,
    start: {},
    browser: true,
    files: {
      ...app.files,
      'src/dep.ts': dep(framework, 'DEP_FIRST'),
      'src/routes/index.tsx': route(framework, shape, 1),
    },
  })
  const browser = await openTestPage(server.url!)
  await browser.waitForText('step-1', { selector: '[data-probe=home]' })
  const editRoute = async (step: number) => {
    const loads = browser.loads()
    await server.edit({ 'src/routes/index.tsx': route(framework, shape, step) })
    await browser.waitForText(`step-${step}`, {
      selector: '[data-probe=home]',
      timeout: 10_000,
    })
    return browser.loads() - loads
  }
  return { server, browser, editRoute, deleted: () => overlay(browser) }
}

const overlay = (browser: BrowserPage) =>
  browser.page.locator('vite-error-overlay').waitFor({ state: 'attached' })

const plainDep = (label: string) => `export const label = '${label}'\n`

const restoreReloads = { react: 0, solid: 1 }

describe('Vite dev: a file a route reads, deleted and restored', () => {
  test.each(['react', 'solid'] as const)(
    '%s, an import the component renders: the return shows the restored file, edits after it apply in place',
    async (framework) => {
      const { server, browser, editRoute, deleted } = await open(
        framework,
        'kept',
      )
      await server.edit({ 'src/dep.ts': null })
      await deleted()
      const loads = browser.loads()
      await server.edit({ 'src/dep.ts': dep(framework, 'DEP_BACK') })
      await browser.waitForText('DEP_BACK step-1', {
        selector: '[data-probe=home]',
      })
      await expect
        .poll(() => browser.loads() - loads)
        .toBe(restoreReloads[framework])
      expect(await editRoute(2)).toBe(0)
      expect(await browser.text('[data-probe=home]')).toBe('DEP_BACK step-2')
      expect(await editRoute(3)).toBe(0)
      expect(await editRoute(4)).toBe(0)
      expect(await browser.page.locator('vite-error-overlay').count()).toBe(0)
    },
  )

  test.each(['react', 'solid'] as const)(
    '%s, an import the component renders: after the return, edits of the restored file apply in place',
    async (framework) => {
      const { server, browser, editRoute, deleted } = await open(
        framework,
        'kept',
      )
      await server.edit({ 'src/dep.ts': null })
      await deleted()
      const loads = browser.loads()
      await server.edit({ 'src/dep.ts': dep(framework, 'DEP_BACK') })
      await browser.waitForText('DEP_BACK step-1', {
        selector: '[data-probe=home]',
      })
      await expect
        .poll(() => browser.loads() - loads)
        .toBe(restoreReloads[framework])
      const restored = browser.loads()
      for (const label of ['DEP_AFTER', 'DEP_AGAIN']) {
        await server.edit({ 'src/dep.ts': dep(framework, label) })
        await browser.waitForText(`${label} step-1`, {
          selector: '[data-probe=home]',
          timeout: 10_000,
        })
      }
      expect(await editRoute(2)).toBe(0)
      expect(await browser.text('[data-probe=home]')).toBe('DEP_AGAIN step-2')
      expect(await editRoute(3)).toBe(0)
      expect(browser.loads() - restored).toBe(0)
      expect(await browser.page.locator('vite-error-overlay').count()).toBe(0)
    },
  )

  // On Solid the return leaves the page one version behind until the next edit
  // (solid-refresh; not asserted).
  test.each(['react', 'solid'] as const)(
    '%s, the file read by the module of the route component: no reload, the next edit of the file shows',
    async (framework) => {
      const app = apps[framework]
      const server = await startDevServer({
        ...app,
        start: {},
        browser: true,
        files: {
          ...app.files,
          'src/dep.ts': plainDep('DEP_FIRST'),
          'src/home.tsx': `import { label } from './dep'
export function Home() {
  return <p data-probe="home">{label}</p>
}
`,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/${framework}-router'
import { Home } from '../home'
export const Route = createFileRoute('/')({ ssr: false, component: Home })
`,
        },
      })
      const browser = await openTestPage(server.url!)
      await browser.waitForText('DEP_FIRST', { selector: '[data-probe=home]' })
      const loads = browser.loads()
      await server.edit({ 'src/dep.ts': null })
      await overlay(browser)
      await server.edit({ 'src/dep.ts': plainDep('DEP_BACK') })
      if (framework === 'react') {
        await browser.waitForText('DEP_BACK', {
          selector: '[data-probe=home]',
        })
      }
      for (const label of ['DEP_AFTER', 'DEP_LAST']) {
        await server.edit({ 'src/dep.ts': plainDep(label) })
        await browser.waitForText(label, {
          selector: '[data-probe=home]',
          timeout: 10_000,
        })
      }
      expect(browser.loads() - loads).toBe(0)
    },
  )

  test('solid, an import the component renders, the route edited while the file is missing: the return shows both, edits after it apply in place', async () => {
    const framework = 'solid'
    const { server, browser, editRoute, deleted } = await open(
      framework,
      'kept',
    )
    const routeImport = () =>
      browser.page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/src/routes/index.tsx',
      )
    let imported = routeImport()
    await server.edit({ 'src/dep.ts': null })
    await imported
    await deleted()
    imported = routeImport()
    await server.edit({
      'src/routes/index.tsx': route(framework, 'kept', 2),
    })
    await imported
    const loads = browser.loads()
    await server.edit({ 'src/dep.ts': dep(framework, 'DEP_BACK') })
    await browser.waitForText('DEP_BACK step-2', {
      selector: '[data-probe=home]',
    })
    await expect
      .poll(() => browser.loads() - loads)
      .toBe(restoreReloads[framework])
    expect(await editRoute(3)).toBe(0)
    expect(await browser.text('[data-probe=home]')).toBe('DEP_BACK step-3')
    expect(await editRoute(4)).toBe(0)
    expect(await browser.page.locator('vite-error-overlay').count()).toBe(0)
  })

  test.each(['react', 'solid'] as const)(
    '%s, an import only a server fn handler reads: a file created meanwhile sends nothing, edits after the return apply in place',
    async (framework) => {
      const { server, browser, editRoute } = await open(framework, 'erased')
      const loads = browser.loads()
      await server.edit({ 'src/dep.ts': null })
      expect(
        (await server.edit({ 'src/other.ts': 'export const x = 1\n' })).filter(
          (m) => m.type !== 'custom',
        ),
      ).toEqual([])
      await server.edit({ 'src/dep.ts': dep(framework, 'DEP_BACK') })
      expect(await editRoute(2)).toBe(0)
      expect(await editRoute(3)).toBe(0)
      expect(await editRoute(4)).toBe(0)
      expect(browser.loads() - loads).toBe(0)
      expect(await browser.page.locator('vite-error-overlay').count()).toBe(0)
    },
  )
})
