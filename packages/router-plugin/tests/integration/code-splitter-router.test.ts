/**
 * Split route options rendered by a real router in a real build: the
 * error, not-found and pending components load from their own chunks and
 * render where the router needs them.
 */
import { describe, expect, test } from 'vitest'
import { build, head, renderAtEntry, rootRoute } from '../build-harness'
import type { BuildEnv } from '@tanstack/compiler-test-utils/build-harness'

const routes = {
  'routes/__root.tsx': rootRoute,
  'routes/error.tsx': `${head}export const Route = createFileRoute('/error')({
  loader: () => {
    throw new Error('failed')
  },
  component: () => <p>page</p>,
  errorComponent: () => <p>{'MARK_ERROR'}</p>,
})
`,
  'routes/missing.tsx': `${head}import { notFound } from '@tanstack/react-router'
export const Route = createFileRoute('/missing')({
  loader: () => {
    throw notFound()
  },
  component: () => <p>page</p>,
  notFoundComponent: () => <p>{'MARK_NOT_FOUND'}</p>,
})
`,
  'routes/pending.tsx': `${head}export const Route = createFileRoute('/pending')({
  loader: () => new Promise(() => {}),
  pendingMs: 0,
  component: () => <p>page</p>,
  pendingComponent: () => <p>{'MARK_PENDING'}</p>,
})
`,
}

const entries: Record<BuildEnv, string> = {
  client: renderAtEntry,
  ssr: `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export async function renderAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  return renderToString(createElement(RouterProvider, { router }))
}
`,
}

const cases = {
  client: [
    { path: '/error', marker: 'MARK_ERROR' },
    { path: '/missing', marker: 'MARK_NOT_FOUND' },
    { path: '/pending', marker: 'MARK_PENDING' },
  ],
  // (a server render never shows a pending component)
  ssr: [
    { path: '/error', marker: 'MARK_ERROR' },
    { path: '/missing', marker: 'MARK_NOT_FOUND' },
  ],
}

describe.each(['client', 'ssr'] as const)('a Vite %s build', (env) => {
  test('renders split error, not-found and pending components through the router', async () => {
    const app = await build({
      bundler: 'vite',
      env,
      files: { ...routes, 'entry.ts': entries[env] },
      pluginOptions: {
        codeSplittingOptions: {
          defaultBehavior: [
            ['component'],
            ['errorComponent'],
            ['notFoundComponent'],
            ['pendingComponent'],
          ],
        },
      },
    })
    const { result } = await app.run(`const results = {}
for (const { path, marker } of ${JSON.stringify(cases[env])}) {
  results[path] = (await entry.renderAt(path, marker)).includes(marker)
}
return results`)
    expect({
      placement: Object.fromEntries(
        cases[env].map(({ marker }) => [marker, app.where(marker)]),
      ),
      rendered: result,
    }).toEqual({
      placement: Object.fromEntries(
        cases[env].map(({ marker }) => [marker, 'lazy']),
      ),
      rendered: Object.fromEntries(cases[env].map(({ path }) => [path, true])),
    })
  })
})

test('an empty `defaultBehavior` splits nothing but what `splitBehavior` asks for', async () => {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    files: {
      'routes/__root.tsx': rootRoute,
      'routes/heavy.tsx': `${head}export const Route = createFileRoute('/heavy')({
  component: () => <p>{'MARK_HEAVY'}</p>,
})
`,
      'routes/light.tsx': `${head}export const Route = createFileRoute('/light')({
  component: () => <p>{'MARK_LIGHT'}</p>,
})
`,
      'entry.ts': entries.client,
    },
    pluginOptions: {
      codeSplittingOptions: {
        defaultBehavior: [],
        splitBehavior: ({ routeId }) =>
          routeId === '/heavy' ? [['component']] : undefined,
      },
    },
  })
  const { result } = await app.run(`const results = {}
for (const [path, marker] of [['/heavy', 'MARK_HEAVY'], ['/light', 'MARK_LIGHT']]) {
  results[path] = (await entry.renderAt(path, marker)).includes(marker)
}
return results`)
  expect({
    placement: {
      heavy: app.where('MARK_HEAVY'),
      light: app.where('MARK_LIGHT'),
    },
    rendered: result,
  }).toEqual({
    placement: { heavy: 'lazy', light: 'eager' },
    rendered: { '/heavy': true, '/light': true },
  })
})
