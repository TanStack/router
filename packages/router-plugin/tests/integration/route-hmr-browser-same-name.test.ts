/**
 * Route HMR when an edit gives a component option another component under the same name (an import from another
 * module, a conditional value): the page shows the new component (SPEC J3.3); whether it mounts anew is the
 * framework's refresh contract (J3.2).
 */
import { describe } from 'vitest'
import { test } from '../test'

const inPlace = { reloaded: false, errors: [] }

const layouts = Object.fromEntries(
  ['classic', 'modern'].map((name) => [
    `layouts/${name}.tsx`,
    `export function Shell() {
  return <p>${name} shell</p>
}
`,
  ]),
)

// main: kept showing the old layout (same binding name), and later edits of the new one never showed
describe.each(['react', 'solid'] as const)(
  'vite, %s: a same-named component imported from another module',
  (target) => {
    test.for([
      {
        name: 'the root route',
        file: 'routes/__root.tsx',
        autoCodeSplitting: true,
        route: (
          from: string,
        ) => `import { createRootRoute } from '@tanstack/${target}-router'
import { Shell } from '../layouts/${from}'
export const Route = createRootRoute({ component: Shell })
`,
      },
      {
        name: 'an unsplit route',
        file: 'routes/index.tsx',
        autoCodeSplitting: false,
        route: (
          from: string,
        ) => `import { createFileRoute } from '@tanstack/${target}-router'
import { Shell } from '../layouts/${from}'
export const Route = createFileRoute('/')({ component: Shell })
`,
      },
      {
        name: 'a split route',
        file: 'routes/index.tsx',
        autoCodeSplitting: true,
        route: (
          from: string,
        ) => `import { createFileRoute } from '@tanstack/${target}-router'
import { Shell } from '../layouts/${from}'
export const Route = createFileRoute('/')({ component: Shell })
`,
      },
    ])(
      '$name: switching the import shows the other component',
      async (
        { file, route, autoCodeSplitting },
        { expect, openRouteHmrPage },
      ) => {
        const app = await openRouteHmrPage({
          target,
          pluginOptions: { autoCodeSplitting },
          files: {
            ...layouts,
            ...(file === 'routes/index.tsx'
              ? {}
              : {
                  'routes/index.tsx': `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({})
`,
                }),
            [file]: route('classic'),
          },
          ready: 'classic shell',
        })
        // a root route is not split
        expect(app.splitOutputs() > 0, 'split').toBe(
          autoCodeSplitting && file === 'routes/index.tsx',
        )
        expect(
          await app.edit({ [file]: route('modern') }, 'modern shell'),
        ).toEqual(inPlace)
      },
    )
  },
)

// main: flipping the condition showed nothing
describe('vite, react: a conditional component value', () => {
  const route = (
    flag: boolean,
  ) => `import { createFileRoute } from '@tanstack/react-router'
const flag = ${flag}
function Wide() {
  return <p>wide layout</p>
}
function Narrow() {
  return <p>narrow layout</p>
}
export const Route = createFileRoute('/')({ component: flag ? Wide : Narrow })
`
  test.for([false, true])(
    'flipping the condition shows the other component (autoCodeSplitting: %s)',
    async (autoCodeSplitting, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        pluginOptions: { autoCodeSplitting },
        files: { 'routes/index.tsx': route(true) },
        ready: 'wide layout',
      })
      expect(
        await app.edit({ 'routes/index.tsx': route(false) }, 'narrow layout'),
      ).toEqual(inPlace)
    },
  )
})

// dev code writes nothing onto a component value
describe('vite, react: a frozen split component', () => {
  const route = (
    version: string,
  ) => `import { createFileRoute } from '@tanstack/react-router'
import { memo } from 'react'
function Page() {
  return <p>frozen page ${version}</p>
}
export const Route = createFileRoute('/')({ component: Object.freeze(memo(Page)) })
`
  test('renders, and an edit shows', async ({ expect, openRouteHmrPage }) => {
    const app = await openRouteHmrPage({
      files: { 'routes/index.tsx': route('v1') },
      ready: 'frozen page v1',
    })
    const edited = await app.edit(
      { 'routes/index.tsx': route('v2') },
      'frozen page v2',
    )
    expect(edited.errors).toEqual([])
  })

  test('given as a named import renders', async ({
    expect,
    openRouteHmrPage,
  }) => {
    const app = await openRouteHmrPage({
      files: {
        'page.tsx': `export const Page = Object.freeze(() => <p>frozen page</p>)\n`,
        'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Page } from '../page'
export const Route = createFileRoute('/')({ component: Page })
`,
      },
      ready: 'frozen page',
    })
    expect(app.splitOutputs()).toBeGreaterThan(0)
  })
})
