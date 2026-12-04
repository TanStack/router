/**
 * The route modules React route HMR emits keep the route's components working,
 * and importers of the route module's exports get the components the route
 * uses. Edits: integration/route-hmr-browser-names and -options.
 */
import { describe, expect, it } from 'vitest'
import {
  appTsconfig,
  expectExportedRouteOptions,
  expectSharedOverloads,
  exportsImporter,
} from './dev-server'
import { expectValidModules, head, loadRoute } from './route-app'
import type { ExportedRouteOptionsCase } from './dev-server'

const unsplit = { hmr: true, pluginOptions: { autoCodeSplitting: false } }

describe('route HMR keeps route components working under their names', () => {
  // Source: ReactFreshBabelPlugin-test "registers top-level exported function
  // declarations" and "registers top-level exported named arrow functions"
  it.each([
    [
      'export function page',
      `export function page() { return <p>hi</p> }`,
      'page',
    ],
    [
      'export { page }',
      `const page = () => <p>hi</p>\nexport { page }`,
      'page',
    ],
    [
      'export default page',
      `function page() { return <p>hi</p> }\nexport default page`,
      'default',
    ],
  ])(
    'a lowercase component exported as %s is what a module importing it gets (autoCodeSplitting: false)',
    async (_, declaration, name) => {
      const route = await loadRoute(
        `${head}${declaration}\nexport const Route = createFileRoute('/page')({ component: page })`,
        {
          ...unsplit,
          routeId: '/page',
          tsconfig: appTsconfig,
          files: { 'importer.ts': exportsImporter },
        },
      )
      expect(
        await route.run(`const { bindings } = await app('importer.ts')
const value = bindings[${JSON.stringify(name)}]
return [value === Route.options.component, await renderComponent(value)]`),
      ).toEqual([true, '<p>hi</p>'])
    },
  )

  // A lowercase component the route HMR code renames for React Refresh,
  // declared by a shorthand destructuring (its key stays) or by a `var`
  // declared again (every declaration renamed once)
  it.each([
    ['a shorthand destructuring', `const { page } = { page: () => <p>hi</p> }`],
    [
      'a var declared again',
      `var page = () => <p>first</p>\nvar page = () => <p>hi</p>`,
    ],
  ])(
    'a lowercase component declared by %s renders as the route component (autoCodeSplitting: false)',
    async (_, declaration) => {
      const route = await loadRoute(
        `${head}${declaration}\nexport const Route = createFileRoute('/page')({ component: page })`,
        { ...unsplit, routeId: '/page', tsconfig: appTsconfig },
      )
      await expectValidModules(route)
      expect(await route.run(`return render('component')`)).toBe('<p>hi</p>')
    },
  )

  // the lowercase component is one binding of an exported
  // declaration with others; each export keeps its own binding
  describe.each([
    ['autoCodeSplitting: false', unsplit],
    ['automatic code splitting', { hmr: true }],
  ])('(%s)', (_, options) => {
    it.each([
      [
        'a destructuring',
        `export const { component, meta } = makeViews()`,
        ['component', 'meta'],
      ],
      [
        'a declarator beside a destructuring',
        `export const component = makeViews().component, { meta, title } = makeViews()`,
        ['component', 'meta', 'title'],
      ],
    ])(
      'a lowercase component exported in %s leaves every other export its own value',
      async (_name, declaration, names) => {
        const route = await loadRoute(
          `${head}import { makeViews } from './views'
${declaration}
export const Route = createFileRoute('/page')({ component })`,
          {
            ...options,
            routeId: '/page',
            tsconfig: appTsconfig,
            files: {
              'importer.ts': exportsImporter,
              'views.tsx': `const component = () => <p>hi</p>
export const makeViews = () => ({ component, meta: { kind: 'meta' }, title: 'title' })
`,
            },
          },
        )
        expect(
          await route.run(`const { bindings } = await app('importer.ts')
return {
  names: ${JSON.stringify(names)}.filter((name) => name in bindings),
  component: bindings.component === Route.options.component,
  meta: bindings.meta,
  title: bindings.title ?? null,
  html: await renderComponent(bindings.component),
}`),
        ).toEqual({
          names,
          component: true,
          meta: { kind: 'meta' },
          title: names.includes('title') ? 'title' : null,
          html: '<p>hi</p>',
        })
      },
    )
  })

  // Source: ReactFreshBabelPlugin-test "does not consider require-like methods to be HOCs"
  it('leaves an imported lowercase component to the module that declares it', async () => {
    const route = await loadRoute(
      `${head}import { page } from './page'
export const Route = createFileRoute('/')({ component: page })`,
      {
        ...unsplit,
        files: { 'page.tsx': `export const page = () => null\n` },
      },
    )
    expect(
      await route.run(
        `return options.component === (await app('page.tsx')).page`,
      ),
    ).toBe(true)
  })

  // Source: ReactFreshBabelPlugin-test "registers top-level function
  // declarations" (an inner binding with the component's name)
  it('keeps an inner binding named like the lowercase component working', async () => {
    const route = await loadRoute(
      `${head}function page() {
  const page = 'inner-marker'
  return <p>{page}</p>
}
export const Route = createFileRoute('/')({ component: page })`,
      unsplit,
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe(
      '<p>inner-marker</p>',
    )
  })
})

describe('route HMR leaves options React Refresh does not handle as they are', () => {
  it('keeps a method-shorthand component option working', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute('/')({
  component() {
    return <p>hi</p>
  },
})`,
      unsplit,
    )
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>hi</p>')
  })
})

/**
 * A higher-order component call React HMR hoists out of the route statement
 * reads an earlier declarator of the statement (`const Helper = Page, Route
 * = …`): the module loads and the component renders. Unsplit, and with
 * splitting on but the component kept (`codeSplitGroupings: []`).
 */
describe.each([
  ['autoCodeSplitting: false', unsplit, ''],
  [
    'codeSplitGroupings: []',
    { hmr: true },
    `
  codeSplitGroupings: [],`,
  ],
] as const)(
  'route HMR and a component call reading an earlier declarator (%s)',
  (_, options, groupings) => {
    it('the route module loads and the component renders', async () => {
      const route = await loadRoute(
        `${head}import { memo } from 'react'
function Page() {
  return <p>page</p>
}
export const Helper = Page,
  Route = createFileRoute('/')({${groupings}
    component: memo(Helper),
  })
`,
        options,
      )
      await expectValidModules(route)
      expect(await route.run(`return render('component')`)).toBe('<p>page</p>')
    })
  },
)

/**
 * Importers of the route module's exports get the values the route options
 * use (#8504). Split class, aliased and overload-alias cases:
 * known-bugs-dev-server.test.ts.
 */
describe.each([true, false])(
  'route module exports with React HMR and autoCodeSplitting=%s',
  (autoCodeSplitting) => {
    const cases: Array<ExportedRouteOptionsCase> = [
      {
        name: 'function',
        declaration:
          'export function component() { see(component); return <p>function</p> }',
        options: 'component',
        exported: { component: ['component'] },
        split: false,
      },
      {
        name: 'overloaded function',
        declaration:
          "import type { ReactNode } from 'react'\nexport function component(): ReactNode\nexport function component() { see(component); return <p>overloaded</p> }",
        options: 'component',
        exported: { component: ['component'] },
        split: false,
      },
      {
        name: 'function used by two options',
        declaration:
          'export function component() { see(component); return <p>two options</p> }',
        options: 'component, errorComponent: component',
        exported: { component: ['component', 'errorComponent'] },
        split: false,
      },
      {
        name: 'variable',
        declaration:
          'export const component = () => { see(component); return <p>variable</p> }',
        options: 'component',
        exported: { component: ['component'] },
        split: false,
      },
      {
        name: 'variables declared together',
        declaration:
          'export const component = () => { see(component); return <p>component</p> }, pendingComponent = () => { see(pendingComponent); return <p>pending</p> }',
        options: 'component, pendingComponent',
        exported: {
          component: ['component'],
          pendingComponent: ['pendingComponent'],
        },
        split: false,
      },
      {
        name: 'default',
        declaration:
          'export default function component() { see(component); return <p>default</p> }',
        options: 'component',
        exported: { default: ['component'] },
        split: false,
      },
      {
        name: 'class',
        declaration: `import { Component } from 'react'
export class component extends Component { render() { see(component); return <p>class</p> } }`,
        options: 'component',
        exported: { component: ['component'] },
        split: false,
      },
      {
        name: 'aliased',
        declaration:
          'function component() { see(component); return <p>aliased</p> }; export { component as View }',
        options: 'component',
        exported: { View: ['component'] },
        split: true,
      },
    ]

    // An exported option value stays, as on main: identity asserted unsplit
    it.each(cases)(
      'keep a $name component exported as the route option value',
      async ({ declaration, options, exported, split }) => {
        await expectExportedRouteOptions(
          `${head}${declaration}
export const Route = createFileRoute('/page')({ ${options} })`,
          exported,
          autoCodeSplitting,
          !(autoCodeSplitting && split),
          autoCodeSplitting && split,
        )
      },
    )

    it('keep exported overloads and their aliases that unsplit and split options call', async () => {
      await expectSharedOverloads(autoCodeSplitting)
    })
  },
)
