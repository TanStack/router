/**
 * Known code-splitter bugs of main (oracle/KNOWN-BUGS.md): groupings, options
 * read from the environment, exported bindings and TypeScript-only syntax.
 * Each test asserts the correct behaviour.
 */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { expectValidModules, head, loadRoute } from '../../route-app'
import type { RouteApp } from '../../route-app'

/** Whether the dev server warned naming the route file (J2.8; wording free). */
async function reportsNotSplit(route: RouteApp) {
  return (
    findDiagnostics(await route.diagnostics(), {
      severity: 'warning',
      file: route.url.slice(1),
      root: route.host.root,
    }).length > 0
  )
}

describe('code-split groupings', () => {
  // main: groupings in a module-level constant are refused.
  test('groupings declared in a module-level constant are honoured', async () => {
    const route =
      await loadRoute(`${head}const groupings: Array<Array<'loader' | 'component'>> = [
  ['loader'],
  ['component'],
]
export const Route = createFileRoute('/')({
  codeSplitGroupings: groupings,
  loader: () => 'data',
  component: () => <p>page</p>,
})
`)
    expect(
      await route.run(
        `return [await options.loader(), await render('component')]`,
      ),
    ).toEqual(['data', '<p>page</p>'])
    expect(await route.groups()).toEqual([['component'], ['loader']])
  })
})

describe('route options read from the environment', () => {
  // main: a split global or ambient `declare const` component is exported
  // from the chunk under an undeclared name, or erased.
  test.each([
    { name: 'an undeclared global', declaration: '' },
    {
      name: 'an ambient declare const',
      declaration: 'declare const TsrGlobalPage: () => string\n',
    },
  ])('a component read from $name renders', async ({ declaration }) => {
    const route = await loadRoute(
      `${head}${declaration}export const Route = createFileRoute('/')({
  component: TsrGlobalPage,
})
`,
    )
    expect(
      await route.run(`return render('component')`, {
        before: `globalThis.TsrGlobalPage = () => 'global page'`,
      }),
    ).toBe('global page')
  })
})

describe('exported bindings', () => {
  // main: the unsplit warning is shown only when the compiler changes the
  // module, so a production build whose only candidate is exported says nothing.
  test.each([
    {
      name: 'an exported function',
      declaration: `export function Page() {
  return <p>page</p>
}`,
      binding: 'Page',
    },
    {
      name: 'a default-exported function',
      declaration: `export default function Page() {
  return <p>page</p>
}`,
      binding: 'Page',
    },
    {
      name: 'a function exported as default by name',
      declaration: `function Page() {
  return <p>page</p>
}
export default Page`,
      binding: 'Page',
    },
    {
      name: 'a function exported as default by specifier',
      declaration: `function Page() {
  return <p>page</p>
}
export { Page as default }`,
      binding: 'Page',
    },
    {
      name: 'an exported destructuring of a call',
      declaration: `const createBits = () => ({
  component: () => <p>page</p>,
  loader: () => ({ message: 'hello' }),
})
export const { component: Page, loader } = createBits()`,
      binding: 'Page',
      options: 'loader, ',
    },
  ])(
    'an exported component ($name) that is the only split candidate is split or reported as not code-split',
    async ({ declaration, binding, options = '' }) => {
      // A host of its own: the compiler reports once per (file, reason) and
      // server
      const route = await loadRoute(
        `${head}${declaration}
export const Route = createFileRoute('/')({ ${options}component: ${binding} })
`,
        { fresh: true },
      )
      expect(await route.run(`return render('component')`)).toBe('<p>page</p>')
      expect({
        split: await route.isLazy('component'),
        warned: await reportsNotSplit(route),
      }).not.toEqual({ split: false, warned: false })
    },
  )

  // main: with `export { Route }` the chunk creates the route again.
  test('a split component reads the route the route module exports through export { Route }', async () => {
    const route = await loadRoute(
      `${head}const Route = createFileRoute('/')({
  component: Page,
})
function Page() {
  return <p>{Route.id}</p>
}
export { Route }
`,
    )
    // A second route object would have no id
    expect(await route.run(`return renderRoute()`)).toBe('<p>/</p>')
  })

  // main: "Duplicate declaration" for a default-exported component another
  // split option renders (its identity is not asserted: the chunk copies it).
  test('a split option renders the default-exported component other modules import', async () => {
    const route = await loadRoute(
      `${head}import type { ReactNode } from 'react'
import { see } from './see'
export default function Bar(props: { children?: ReactNode }) {
  return <div>{props.children}</div>
}
function NoForget(props: { noForget?: string }) {
  see(Bar)
  return <Bar>{props.noForget}</Bar>
}
export const Route = createFileRoute('/')({ component: Bar, errorComponent: NoForget })
`,
      {
        files: {
          'see.ts': `export const seen: Array<unknown> = []
export const see = (value: unknown) => seen.push(value)
`,
          'importer.ts': `export { default } from './route'\n`,
        },
      },
    )
    expect(
      await route.run(`const rendered = await render('errorComponent', { noForget: 'x' })
const { default: imported } = await app('importer.ts')
const { seen } = await app('see.ts')
return { rendered, seen: seen.length, imported: typeof imported }`),
    ).toEqual({ rendered: '<div>x</div>', seen: 1, imported: 'function' })
  })

  // main: a split component rendering another option's exported component,
  // which reads `Route`, throws "NotFound is not defined".
  test.each([
    {
      name: 'export function',
      declaration: `export function NotFound() {
  return <i>{Route.options.staticData.label}</i>
}`,
    },
    {
      name: 'export const',
      declaration: `export const NotFound = () => <i>{Route.options.staticData.label}</i>`,
    },
  ])(
    'a split component renders the exported component of another option that reads Route ($name)',
    async ({ declaration }) => {
      const route = await loadRoute(`${head}${declaration}
export const Route = createFileRoute('/')({
  component: () => <p><NotFound /></p>,
  staticData: { label: 'nf' },
  notFoundComponent: NotFound,
})
`)
      expect(await route.run(`return render('component')`)).toBe(
        '<p><i>nf</i></p>',
      )
    },
  )

  // main: "Duplicate declaration" for a default-exported function the loader
  // and a split component call.
  test('a default-exported function the loader and the split component call works on one state', async () => {
    const route = await loadRoute(
      `${head}import { init } from './state'
const store = init({ n: 0 })
export default function bump() {
  return ++store.n
}
export const Route = createFileRoute('/')({
  loader: () => bump(),
  component: () => <p>{bump()}</p>,
})
`,
      {
        files: {
          'state.ts': `export let inits = 0
export const init = <T,>(value: T) => {
  inits++
  return value
}
`,
          'importer.ts': `export { default } from './route'\n`,
        },
      },
    )
    expect(
      await route.run(`const { default: bump } = await app('importer.ts')
return [
  options.loader(),
  await render('component'),
  bump(),
  (await app('state.ts')).inits,
]`),
    ).toEqual([1, '<p>2</p>', 3, 1])
  })

  // main: "Export 'load' is not defined" for a split loader in an export list.
  test('a split loader exported through an export list keeps working', async () => {
    const route = await loadRoute(
      `${head}function load() {
  return 'data'
}
export { load }
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: load,
  component: () => <p>page</p>,
})
`,
      { files: { 'importer.ts': `export { load } from './route'\n` } },
    )
    expect(
      await route.run(`const { load } = await app('importer.ts')
return [await options.loader(), load()]`),
    ).toEqual(['data', 'data'])
  })

  // An exported errorComponent as written in the repository's examples (`as
  // any`, an HOC call): it renders, and is split or reported (SPEC J2.4, J2.8).
  test.each([
    'PostErrorComponent',
    'PostErrorComponent as any',
    'PostErrorComponent as typeof PostErrorComponent',
    'withAuth(PostErrorComponent)',
    'memo(PostErrorComponent)',
  ])(
    'an exported errorComponent written as `%s` renders, split or reported',
    async (value) => {
      // A host of its own: each row reads what compiling its route reports
      const route = await loadRoute(
        `${head}import { withAuth } from './with-auth'
import { see } from './see'
import { memo } from 'react'
export const Route = createFileRoute('/posts/$postId')({
  errorComponent: ${value},
  component: () => <p>post</p>,
})
export function PostErrorComponent() {
  see(PostErrorComponent)
  return <p>error</p>
}
`,
        {
          routeId: '/posts/$postId',
          fresh: true,
          files: {
            'with-auth.ts': `export const withAuth = <T,>(component: T) => component\n`,
            'see.ts': `export const seen: Array<unknown> = []
export const see = (value: unknown) => seen.push(value)
`,
            'importer.ts': `import { PostErrorComponent } from './route'
export const imported = PostErrorComponent
`,
          },
        },
      )
      expect({
        rendered: await route.run<string>(`await app('importer.ts')
return render('errorComponent')`),
        splitOrReported:
          (await route.isLazy('errorComponent')) ||
          (await reportsNotSplit(route)),
      }).toEqual({ rendered: '<p>error</p>', splitOrReported: true })
    },
  )
})

describe('TypeScript-only syntax', () => {
  // main (fixed there too, #8867): `export @dec class` is refused, valid since
  // TypeScript 5.0 (SPEC §2.1, G1). The page does not run it.
  test('a decorator after `export` compiles', async () => {
    const route = await loadRoute(
      `${head}import { injectable } from 'tsyringe'
export @injectable() class Store {}
export const Route = createFileRoute('/')({ component: () => <div /> })
`,
      {
        // Vite's watcher reports no edit under node_modules
        fresh: true,
        files: {
          'node_modules/tsyringe/package.json': JSON.stringify({
            name: 'tsyringe',
            type: 'module',
            exports: './index.js',
          }),
          'node_modules/tsyringe/index.js': `export const injectable = () => (value) => value\n`,
        },
      },
    )
    await expectValidModules({ reference: await route.transform() })
    expectNoDiagnostic(problems(await route.diagnostics()), {
      severity: 'error',
      file: 'route.tsx',
      root: route.host.root,
    })
  })

  // main: a constructor parameter decorator (`experimentalDecorators`) fails
  // to parse.
  test('a class with a parameter decorator that the split component uses compiles into parseable modules', async () => {
    const route = await loadRoute(
      `${head}import { Inject } from './di'
class Service {
  constructor(@Inject() readonly dep: unknown) {}
}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{String(new Service(1).dep)}</p>,
})
`,
      {
        tsconfig: { experimentalDecorators: true },
        files: {
          'di.ts': `export const Inject = () => (_target: unknown, _key: unknown, _index: number) => {}\n`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [options.loader(), await render('component')]`),
    ).toEqual(['data', '<p>1</p>'])
    expectNoDiagnostic(problems(await route.diagnostics()), {
      severity: 'error',
      file: 'route.tsx',
      root: route.host.root,
    })
    expect(await route.isLazy('component')).toBe(true)
  })

  // main: a type-only import re-exported without `type` loses its import, and
  // the export can no longer be erased ("Export 'Settings' is not defined").
  test.each([
    `import type { Settings } from './settings'`,
    `import { type Settings } from './settings'`,
  ])(
    'a type-only import re-exported as `export { Settings }` is erased (%s)',
    async (importDeclaration) => {
      const route = await loadRoute(
        `${head}${importDeclaration}
export { Settings }
export const Route = createFileRoute('/')({
  component: () => <p>index</p>,
})`,
        {
          files: {
            'settings.ts': `export type Settings = { theme: string }\n`,
          },
        },
      )
      await expectValidModules(route)
    },
  )

  // main: the chunk declares the namespace without its body.
  test('a namespace the split component reads keeps its body', async () => {
    const route =
      await loadRoute(`${head}namespace Labels { export const quiet = 'quiet' }
export const Route = createFileRoute('/')({
  component: () => <p>{Labels.quiet}</p>,
})
`)
    expect(await route.run(`return render('component')`)).toBe('<p>quiet</p>')
  })

  // main: the chunk prints `count as number++`, which does not parse.
  test('an asserted update operand keeps its parentheses in a split component', async () => {
    const route = await loadRoute(`${head}let count = 0
function Page() {
  ;(count as number)++
  return count
}
export const Route = createFileRoute('/')({ component: Page })
`)
    expect(await route.run(`return render('component')`)).toBe('1')
  })

  // main: the chunk prints `a as any ? -x : y`, which does not parse
  // (@babel/generator drops the parentheses).
  test('an asserted conditional test keeps its parentheses in a split component', async () => {
    const route =
      await loadRoute(`${head}function pick(flag: unknown, x: number, y: number) {
  return ((flag) as any) ? -x : y
}
function Page() {
  return <p>{pick(true, 1, 2)}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`)
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>-1</p>')
  })

  // main: the route module prints `<Tag />.props` (@babel/generator drops the
  // parentheses), which Vite does not parse.
  test('a JSX element read as an object keeps its parentheses in the route module', async () => {
    const route =
      await loadRoute(`${head}function Tag(props: { label: string }) {
  return <p>{props.label}</p>
}
export const Route = createFileRoute('/')({
  loader: () => (<Tag label="kept" />).props.label,
  component: () => <p>page</p>,
})
`)
    await expectValidModules(route)
    expect(await route.run(`return options.loader()`)).toBe('kept')
  })

  test('parenthesized JSX keeps working in a split component', async () => {
    const route = await loadRoute(`${head}function Page() {
  return (<p>page</p>)
}
export const Route = createFileRoute('/')({ component: Page })
`)
    await expectValidModules(route)
    expect(await route.run(`return render('component')`)).toBe('<p>page</p>')
  })

  // main: overload signatures stay next to the shared function's import, and
  // the TypeScript transform then drops the import (#8505; without
  // `verbatimModuleSyntax`).
  test('an overloaded function the route module and a split loader share keeps working', async () => {
    const route = await loadRoute(
      `${head}export function helper(value: string): string
export function helper(value: number): number
export function helper(value: string | number) { return value }
export { helper as helperAlias }
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['component'], ['loader']],
  component: () => null,
  beforeLoad: () => helper('before'),
  loader: () => helper(42),
})`,
      {
        tsconfig: { verbatimModuleSyntax: false },
        files: {
          'importer.ts': `export { helper, helperAlias } from './route'\n`,
        },
      },
    )
    expect(
      await route.run(`const imported = await app('importer.ts')
return [
  typeof imported.helper === 'function' && imported.helperAlias === imported.helper,
  options.beforeLoad(),
  await options.loader(),
]`),
    ).toEqual([true, 'before', 42])
  })
})
