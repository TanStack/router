/**
 * Route HMR of React route components under the names users give them (lowercase, exported, reassigned,
 * overloaded; split or not): a body edit shows in place without errors and without mounting the component anew.
 */
import { describe } from 'vitest'
import { countMounts, isAppError, mountsOf } from '../route-hmr-page'
import { test } from '../test'

const inPlace = { reloaded: false, errors: [] }

const withoutLoaderErrors = (errors: Array<string>) =>
  errors.filter((error) => !isAppError(error, 'loader failed'))

// A lowercase component a destructuring assigns from the property of its own name: the property keeps its name.
describe.each(['vite', 'rsbuild'] as const)(
  '%s: a lowercase component destructured with a default',
  (bundler) => {
    const route =
      (declared: string) =>
      (
        version: string,
      ) => `import { createFileRoute } from '@tanstack/react-router'
const FromObject = () => <p>from the object ${version}</p>
const source: any = { comp: FromObject }
var comp = () => <p>first ${version}</p>
${declared}
export const Route = createFileRoute('/')({ component: comp })
`
    test.for([
      {
        name: '`var` in a block',
        route: route(`if (source) { var { comp = null } = source }`),
      },
      {
        name: 'an assignment pattern',
        route: route(`;({ comp = null } = source)`),
      },
      {
        name: 'an assignment pattern in a block',
        route: route(`if (source) { ({ comp = null } = source) }`),
      },
      {
        name: '`var` in a for-of head',
        route: route(`for (var { comp = null } of [source]) {}`),
      },
    ])(
      '$name reads its own property, before and after an edit',
      async ({ route }, { expect, openRouteHmrPage }) => {
        const app = await openRouteHmrPage({
          bundler,
          pluginOptions: { autoCodeSplitting: false },
          files: { 'routes/index.tsx': route('v1') },
          ready: 'from the object v1',
        })
        const edited = await app.edit(
          { 'routes/index.tsx': route('v2') },
          'from the object v2',
        )
        expect(edited.errors).toEqual([])
      },
    )
  },
)

describe('vite: React route components', () => {
  /** A route whose `mode` search parameter picks its component, error (`error`) or pending (`pending`) component. */
  const lowercaseOptionsRoute =
    (options: string) =>
    (
      version: string,
    ) => `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode as string | undefined,
  }),
  loaderDeps: ({ search }) => ({ mode: search.mode }),
  loader: ({ deps }) =>
    deps.mode === 'error'
      ? Promise.reject(new Error('loader failed'))
      : deps.mode === 'pending'
        ? new Promise<never>(() => {})
        : null,
  pendingMs: 0,
  pendingMinMs: 0,
  ${options}
})
function pendingComponent() {
  ${countMounts('pendingComponent')}
  return <p>pendingComponent ${version}</p>
}
function errorComponent() {
  ${countMounts('errorComponent')}
  return <p>errorComponent ${version}</p>
}
function component() {
  ${countMounts('component')}
  return <p>component ${version}</p>
}
`

  test.for([
    {
      name: 'the default groupings',
      options: `pendingComponent: pendingComponent,
  errorComponent: errorComponent,
  component: component,`,
    },
    {
      name: 'each option in its own group',
      options: `codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent']],
  pendingComponent,
  errorComponent,
  component,`,
    },
  ])(
    'declared as lowercase functions, with $name: an edit of the component, the error component and the pending component shows each in place',
    async ({ options }, { expect, openRouteHmrPage }) => {
      const route = lowercaseOptionsRoute(options)
      const file = 'routes/index.tsx'
      const app = await openRouteHmrPage({
        files: { [file]: route('v1') },
        ready: 'component v1',
      })
      expect(app.splitOutputs()).toBeGreaterThan(0)
      let version = 1
      for (const [option, mode] of [
        ['component', undefined],
        ['errorComponent', 'error'],
        ['pendingComponent', 'pending'],
      ] as const) {
        if (mode) {
          await app.evaluate(
            `void window.__APP_ROUTER__.navigate({ to: '/', search: { mode: '${mode}' } })`,
          )
          await app.page.waitForText(`${option} v${version}`, {
            selector: '#app',
          })
        }
        const mounts = await mountsOf(app)
        expect(mounts[option], option).toBeGreaterThan(0)
        version++
        const { reloaded, errors } = await app.edit(
          { [file]: route(`v${version}`) },
          `${option} v${version}`,
        )
        expect(
          { reloaded, errors: withoutLoaderErrors(errors) },
          option,
        ).toEqual(inPlace)
        // the edited loader runs again: only the component's state is the framework's to keep
        if (option === 'component') {
          expect((await mountsOf(app))[option], option).toBe(mounts[option])
        }
      }
    },
  )

  const pageRoute =
    (declaration: (body: string) => string, imports = '', exports = '') =>
    (
      version: string,
    ) => `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
${imports}
${declaration(`{
  ${countMounts('page')}
  return <p>page ${version}</p>
}`)}
${exports}
export const Route = createFileRoute('/')({ component: page })
`

  // main: a split lowercase variable kept its name in the chunk (React Refresh registers PascalCase names only),
  // and a split `export { page }` left the export list in the route module (SyntaxError)
  test.for([
    ...[false, true].flatMap((autoCodeSplitting) => [
      {
        name: 'a function declaration',
        autoCodeSplitting,
        route: pageRoute((body) => `function page() ${body}`),
      },
      {
        name: 'an overloaded function declaration',
        autoCodeSplitting,
        route: pageRoute(
          (body) => `function page(props: { title?: string }): ReactNode
function page(props: any) ${body}`,
          `import type { ReactNode } from 'react'`,
        ),
      },
      {
        name: 'an exported function declaration',
        autoCodeSplitting,
        route: pageRoute((body) => `export function page() ${body}`),
      },
      {
        name: 'a function declaration exported as default',
        autoCodeSplitting,
        route: pageRoute(
          (body) => `function page() ${body}`,
          '',
          'export default page',
        ),
      },
      {
        name: 'a const arrow function',
        autoCodeSplitting,
        route: pageRoute((body) => `const page = () => ${body}`),
      },
      {
        name: 'a function expression that names itself',
        autoCodeSplitting,
        route: pageRoute((body) => `const page = function page() ${body}`),
      },
      {
        name: 'an arrow function exported by an export list',
        autoCodeSplitting,
        route: pageRoute(
          (body) => `const page = () => ${body}`,
          '',
          'export { page }',
        ),
      },
    ]),
  ])(
    'declared lowercase as $name: an edit shows in place without mounting it again (autoCodeSplitting: $autoCodeSplitting)',
    async ({ route, autoCodeSplitting }, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        pluginOptions: { autoCodeSplitting },
        files: { 'routes/index.tsx': route('v1') },
        ready: 'page v1',
      })
      const mounts = await mountsOf(app)
      expect(mounts.page).toBeGreaterThan(0)
      expect(
        await app.edit({ 'routes/index.tsx': route('v2') }, 'page v2'),
      ).toEqual(inPlace)
      expect(await mountsOf(app)).toEqual(mounts)
    },
  )

  // JavaScript only: TypeScript rejects assigning to a function declaration (TS2630)
  test('declared lowercase as a reassigned function declaration: an edit shows in place (autoCodeSplitting: false)', async ({
    expect,
    openRouteHmrPage,
  }) => {
    const route = (version: string) =>
      `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { connect } from '../connect'
function page() {
  ${countMounts('page')}
  return <p>page ${version}</p>
}
page = connect(page)
export const Route = createFileRoute('/')({ component: page })
`
    const app = await openRouteHmrPage({
      pluginOptions: { autoCodeSplitting: false },
      files: {
        'connect.js': `export const connect = (component) => component\n`,
        'routes/index.jsx': route('v1'),
      },
      ready: 'page v1',
    })
    expect(
      await app.edit({ 'routes/index.jsx': route('v2') }, 'page v2'),
    ).toEqual(inPlace)
  })
})
