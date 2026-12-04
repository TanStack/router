/**
 * `<Hydrate>` on Start's Vite dev server in a real page (SPEC J5.1, J5.2, G10):
 * a loaded child hot-updates in place and an unloaded sibling opens edited,
 * split route components' boundaries hydrate, and editing a re-export of
 * `Hydrate` makes importers' elements boundaries or plain elements. Rsbuild:
 * hydrate-dev-rsbuild.test.ts.
 */
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import { describeHmr } from '@tanstack/compiler-test-utils/dev-server'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import {
  editLoadedChild,
  expectEditsReached,
  reactApp,
  reactOptimizeDeps,
  reactWidgets,
} from './hydrate-dev-edits'

describe('Vite dev, React', () => {
  test('a loaded child hot-updates in place, and a sibling opened later shows the edited version', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      files: {
        ...reactApp,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Widgets } from '../widgets'
export const Route = createFileRoute('/')({ component: Widgets })
`,
        'src/widgets.tsx': reactWidgets('<i>v1</i>', 'capture-v1'),
      },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await server.idle()
    expectEditsReached(await editLoadedChild(server, browser, reactWidgets))
    expect(browser.loads()).toBe(1)
    expect(
      describeHmr(
        server.hmr.filter(
          (message) =>
            message.environment === 'client' && message.type === 'full-reload',
        ),
      ),
    ).toEqual([])
    expect(browser.errors).toEqual([])
  })

  test('boundaries of a split route component hydrate the server HTML', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      files: {
        ...reactApp,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { idle, interaction } from '@tanstack/react-start/hydration'
import { Counter } from '../counter'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  return (
    <main>
      <Counter label="route" />
      <Hydrate when={interaction()}><Counter label="deferred" /></Hydrate>
      <Hydrate when={idle()}><Counter label="idle" /></Hydrate>
    </main>
  )
}
`,
      },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    expect(await browser.text('#app')).toBe('route:0deferred:0idle:0')
    const requested = () =>
      browser.page.evaluate(
        () => performance.getEntriesByType('resource').length,
      )
    const count = async (label: string) => {
      const deadline = Date.now() + 10_000
      while (!(await browser.text('#app')).includes(`${label}:1`)) {
        if (Date.now() > deadline) {
          throw new Error(
            `${label} never counted: ${await browser.text('#app')}`,
          )
        }
        await browser.page.locator(`[data-label=${label}]`).click()
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    await count('route')
    await count('idle')
    await server.idle()
    const beforeDeferred = await requested()
    await count('deferred')
    expect(await requested()).toBeGreaterThan(beforeDeferred)
    expect(await browser.text('#app')).toBe('route:1deferred:1idle:1')
    expect(
      await browser.page.evaluate(
        () => (globalThis as any).__recoverable ?? [],
      ),
    ).toEqual([])
    expect(browser.errors).toEqual([])
  })

  test('an edit of an app module that starts or stops re-exporting the Start Hydrate decides whether its importers split', async () => {
    const local = `export const Hydrate = (props: { when?: unknown; children?: unknown }) => props.children\n`
    const server = await startDevServer({
      start: {},
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      files: {
        ...reactApp,
        'src/ui.tsx': local,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { interaction } from '@tanstack/react-start/hydration'
import { Hydrate } from '../ui'
import { Counter } from '../counter'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  return (
    <main>
      <Hydrate when={interaction()}><Counter label="child" /></Hydrate>
    </main>
  )
}
`,
      },
    })
    const childLoaded = async () => {
      const browser = await openTestPage(server.url!)
      await browser.waitForText('hydrated', {
        selector: '[data-testid=hydrated]',
      })
      await server.idle()
      expect(await browser.text('#app')).toBe('child:0')
      expect(browser.errors).toEqual([])
      return browser.page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((entry) => new URL(entry.name).pathname === '/src/counter.tsx'),
      )
    }
    expect(await childLoaded(), 'a plain element').toBe(true)
    await server.edit({
      'src/ui.tsx': `export { Hydrate } from '@tanstack/react-start'\n`,
    })
    expect(await childLoaded(), 'a boundary').toBe(false)
    await server.edit({ 'src/ui.tsx': local })
    expect(await childLoaded(), 'a plain element again').toBe(true)
  })
})
