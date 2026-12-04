/**
 * Route HMR after a loader failed in the browser, on Vite dev: a loader error
 * is the router's state, so route edits update in place, except under Vue's
 * global boundary, which replaced the document shell and reloads.
 */
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { apps, index } from './route-error-apps'
import type { Framework } from './route-error-apps'

const failing = (
  framework: Framework,
  text: string,
  throwInBrowser: boolean,
  errorComponent: boolean,
  thrown = `new Error('loader-fails-in-browser')`,
) => {
  const loader = `loader: () => {
    ${throwInBrowser ? `if (typeof window !== 'undefined') throw ${thrown}\n    ` : ''}return '${text}'
  }`
  const options = `{
  ${loader},
  component: Fails,${errorComponent ? `\n  errorComponent: () => <p data-probe="error">route-error</p>,` : ''}
}`
  return framework === 'vue'
    ? `import { defineComponent } from 'vue'
import { createFileRoute } from '@tanstack/vue-router'
const Fails = defineComponent({
  setup: () => {
    const data = Route.useLoaderData()
    return () => <p data-probe="fails">{data.value}</p>
  },
})
export const Route = createFileRoute('/fails')(${options})
`
    : `import { createFileRoute } from '@tanstack/${framework}-router'
export const Route = createFileRoute('/fails')(${options})
function Fails() {
  const data = Route.useLoaderData()
  return <p data-probe="fails">{${framework === 'solid' ? 'data()' : 'data'}}</p>
}
`
}

async function editAfterLoaderFailure(
  framework: Framework,
  errorComponent: boolean,
  thrown?: string,
) {
  const app = apps[framework]
  const server = await startDevServer({
    ...app,
    start: {},
    browser: true,
    files: {
      ...app.files,
      'src/routes/index.tsx': index(framework, 'home-v1', false),
      'src/routes/fails.tsx': failing(
        framework,
        'fails-v1',
        true,
        errorComponent,
        thrown,
      ),
    },
  })
  const browser = await openTestPage(server.url!)
  await browser.waitForText('home-v1', {
    selector: '[data-probe=home]',
  })
  await browser.page.waitForFunction(
    () => (window as any).__TSR_ROUTER__ !== undefined,
  )
  await browser.page.evaluate(() =>
    (window as any).__TSR_ROUTER__.navigate({ to: '/fails' }),
  )
  await expect
    .poll(
      () =>
        browser.page.evaluate(() =>
          (window as any).__TSR_ROUTER__.stores.matches
            .get()
            .some((match: any) => match.status === 'error'),
        ),
      { timeout: 15_000 },
    )
    .toBe(true)
  if (errorComponent) {
    await browser.waitForText('route-error', {
      selector: '[data-probe=error]',
    })
  }
  await server.idle()

  await server.edit({
    'src/routes/index.tsx': index(framework, 'home-v2', false),
  })
  const reloads = framework === 'vue' && !errorComponent
  if (reloads) {
    await expect.poll(() => browser.loads()).toBe(2)
    await browser.waitForText('fails-v1', {
      selector: '[data-probe=fails]',
    })
    await browser.page.waitForFunction(
      () => (window as any).__TSR_ROUTER__ !== undefined,
    )
  }
  await server.idle()
  await server.edit({
    'src/routes/fails.tsx': failing(
      framework,
      'fails-v2',
      false,
      errorComponent,
    ),
  })
  await browser.waitForText('fails-v2', {
    selector: '[data-probe=fails]',
    timeout: 20_000,
  })
  expect(browser.loads()).toBe(reloads ? 2 : 1)
}

describe('Vite dev, Start with a document shell: route edits after a loader failed', () => {
  describe.each([
    ['a route error component', true],
    ['the global boundary', false],
  ] as const)('caught by %s', (_, errorComponent) => {
    test.each(['react', 'solid', 'vue'] as const)(
      '%s: an edit of another route updates in place, and an edit that fixes the loader shows the fix',
      (framework) => editAfterLoaderFailure(framework, errorComponent),
    )
  })

  // Solid's `ErrorBoundary` wraps a thrown non-`Error` in one (its `cause`).
  test.each([
    ['a string', 'a route error component', true, `'loader-fails-in-browser'`],
    [
      'a plain object',
      'the global boundary',
      false,
      `{ reason: 'loader-fails-in-browser' }`,
    ],
  ] as const)(
    'solid: a loader throwing %s, caught by %s: an edit of another route updates in place, and an edit that fixes the loader shows the fix',
    (_, __, errorComponent, thrown) =>
      editAfterLoaderFailure('solid', errorComponent, thrown),
  )
})
