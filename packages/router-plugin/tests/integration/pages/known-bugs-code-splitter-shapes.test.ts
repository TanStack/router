/**
 * Known code-splitter bugs of main (oracle/KNOWN-BUGS.md): route options and
 * factories written in other shapes, what split chunks hold, names the code
 * splitter generates. Each test asserts the correct behaviour.
 */

import { parseSync } from 'vite'
import { describe, expect, test } from 'vitest'
import {
  diagnosticsOf,
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectValidModules,
  head,
  holdsMarker,
  loadRoute,
} from '../../route-app'
import { servedImports } from '../../served-code'
import type { RouteApp } from '../../route-app'

/** Whether the dev server warned naming the route file (J2.8; wording free). */
async function reportsNotSplit(route: RouteApp) {
  return (
    findDiagnostics(await route.diagnostics(), {
      severity: 'warning',
      file: 'route.tsx',
      root: route.host.root,
    }).length > 0
  )
}

describe('route options written in other shapes', () => {
  // main: options or a factory call wrapped in a cast are not split; a
  // `satisfies` component throws. Our limitation: the goal is a split (J2.8).
  test.each([
    {
      name: 'the options object wrapped in `as any`',
      route: `createFileRoute('/')({ ssr: false, component: Page } as any)`,
    },
    {
      name: 'the options object wrapped in `satisfies object`',
      route: `createFileRoute('/')({ ssr: false, component: Page } satisfies object)`,
    },
    {
      name: 'the route factory call wrapped in `as any`',
      route: `(createFileRoute('/') as any)({ ssr: false, component: Page })`,
    },
  ])('a component is split with $name', async ({ route }) => {
    const loaded = await loadRoute(`${head}export const Route = ${route}
function Page() {
  return <p>page</p>
}
`)
    expect(await loaded.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>page</p>',
    })
  })

  // Controls: these routes render (split or not), so the pins fail only on
  // splitting.
  test.each([
    `createFileRoute('/')({ ssr: false, component: Page } as any)`,
    `(createFileRoute('/') as any)({ ssr: false, component: Page })`,
    `createFileRoute('/')(makeOptions())`,
  ])('a route written as %s renders its component', async (route) => {
    const loaded = await loadRoute(`${head}function Page() {
  return <p>page</p>
}
const makeOptions = () => ({ component: Page })
export const Route = ${route}
`)
    await expectValidModules(loaded)
    expect(await loaded.run(`return render('component')`)).toBe('<p>page</p>')
  })
})

describe('route factories written in other shapes', () => {
  // main: `createFileRoute<'/'>('/')` is left unsplit, silently (J2.8).
  test('a component is split when createFileRoute has a type argument', async () => {
    const route = await loadRoute(`${head}function Page() {
  return <p>page</p>
}
export const Route = createFileRoute<'/'>('/')({ component: Page })
`)
    expect(await route.renderLazy('component')).toEqual({
      lazy: true,
      html: '<p>page</p>',
    })
  })

  // main: options returned by a call are neither split nor reported (J2.8).
  test('route options returned by a call are split or reported', async () => {
    // A server of its own: the compiler warns once per file and run
    const route = await loadRoute(
      `${head}function Page() {
  return <p>page</p>
}
const makeOptions = () => ({ component: Page })
export const Route = createFileRoute('/')(makeOptions())
`,
      { fresh: true },
    )
    expect(await route.run(`return render('component')`)).toBe('<p>page</p>')
    expect({
      split: await route.isLazy('component'),
      warned: await reportsNotSplit(route),
    }).not.toEqual({ split: false, warned: false })
  })

  // main: two file routes of one module share chunk names, so one renders the
  // other's component. Supporting it or reporting the file both fix it.
  test('each of two file routes of one module renders its own component, or the module is reported', async () => {
    const route =
      await loadRoute(`${head}export const Legacy = createFileRoute('/old')({
  component: () => <p>legacy</p>,
})
export const Route = createFileRoute('/')({
  component: () => <p>index</p>,
})
`)
    const root = route.host.root
    let rendered: unknown
    try {
      await route.transform()
      // Both options rendered, each loaded first when it is lazy
      rendered =
        await route.run(`const legacy = exports.Legacy.options.component
await legacy.preload?.()
return [await renderComponent(legacy), await render('component')]`)
    } catch (error) {
      // A refusal names the file (its wording is free), on any channel
      expectDiagnostic(
        [...diagnosticsOf(error), ...(await route.diagnostics())],
        { severity: 'error', file: 'route.tsx', root },
      )
      return
    }
    if (await reportsNotSplit(route)) {
      return
    }
    expect(rendered).toEqual(['<p>legacy</p>', '<p>index</p>'])
  })
})

describe('what split chunks hold', () => {
  // main: a split chunk keeps every exported declaration of the route file,
  // with its imports (SPEC J2.5).
  test('a split chunk holds only what its option needs, not the other exports of the route file', async () => {
    const route = await loadRoute(
      `${head}import { heavy } from './heavy'
export function helper() { return heavy() + 'MARK_helper' }
export class Api { call() { return heavy() + 'MARK_api' } }
export default function Def() { return heavy() + 'MARK_def' }
function Page() { return <div>page</div> }
export const Route = createFileRoute('/')({ component: Page })
`,
      { files: { 'heavy.ts': `export const heavy = () => 'heavy'\n` } },
    )
    expect(await route.run(`return render('component')`)).toBe(
      '<div>page</div>',
    )
    const loaded = await route.loadedBy('component')
    const eager = await route.eagerModules()
    expect({
      holds: ['MARK_helper', 'MARK_api', 'MARK_def'].filter((marker) =>
        loaded.some((code) => holdsMarker(code, marker)),
      ),
      dependsOnHeavy: loaded.some((code) =>
        servedImports(code).includes('/heavy.ts'),
      ),
      eagerHolds: ['MARK_helper', 'MARK_api', 'MARK_def'].filter((marker) =>
        eager.some((code) => holdsMarker(code, marker)),
      ),
    }).toEqual({
      holds: [],
      dependsOnHeavy: false,
      eagerHolds: ['MARK_helper', 'MARK_api', 'MARK_def'],
    })
  })

  // main: as above, for re-exports and a default-exported class.
  test('split chunks do not re-export or declare the re-exports and default class of the route file', async () => {
    const marker = 'default-class-marker-7f3a'
    const route = await loadRoute(
      `${head}export { getPaths, a as getProps } from './lib'
export { foo, bar as baz } from './lib'
export { helper } from './default-lib'
export default class Test {
  render() {
    return '${marker}'
  }
}
export const Route = createFileRoute('/')({
  component: () => <div>home</div>,
  errorComponent: () => <div>error</div>,
})
`,
      {
        files: {
          'lib.ts': `export const getPaths = 1
export const a = 2
export const foo = 3
export const bar = 4
`,
          'default-lib.ts': `export const helper = 5\n`,
        },
      },
    )
    expect(
      await route.run(
        `return [await render('component'), await render('errorComponent')]`,
      ),
    ).toEqual(['<div>home</div>', '<div>error</div>'])
    const loaded = [
      ...(await route.loadedBy('component')),
      ...(await route.loadedBy('errorComponent')),
    ]
    expect(
      loaded.map((code) => ({
        requests: servedImports(code).filter((request) =>
          ['/lib.ts', '/default-lib.ts'].includes(request),
        ),
        holdsClass: holdsMarker(code, marker),
      })),
    ).toEqual(loaded.map(() => ({ requests: [], holdsClass: false })))
    // ... while the route module keeps the class
    expect(
      (await route.eagerModules()).some((code) => holdsMarker(code, marker)),
    ).toBe(true)
  })

  // main: a component from an array destructuring throws "Unexpected
  // splitNode type".
  test('a component declared by an array destructuring of a call shared with the errorComponent renders', async () => {
    const route = await loadRoute(
      `${head}import { createPair } from './factory'
const [Page, ErrorView] = createPair()
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: ErrorView,
})
`,
      {
        files: {
          'factory.ts': `export const createPair = () => [() => 'page', () => 'error']\n`,
        },
      },
    )
    expect(await route.run(`return render('component')`)).toBe('page')
  })
})

describe('names the code splitter generates', () => {
  /** A route file whose split options read `read` (`declaration` first). */
  const nameRoute = (read: string, declaration = '') => `${head}${declaration}
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader'], ['component'], ['errorComponent']],
  loader: () => String(${read}),
  component: () => <p>{String(${read})}</p>,
  errorComponent: () => <p>{String(${read})}</p>,
})
`

  /** What the split options of `nameRoute` read for `name`, and what they should. */
  async function readName(name: string, declaration?: string) {
    const read = declaration?.startsWith('function') ? `${name}()` : name
    const route = await loadRoute(nameRoute(read, declaration), { hmr: true })
    return route.run<{ actual: Array<unknown>; expected: Array<unknown> }>(
      `const value = String(${declaration === undefined ? `globalThis[${JSON.stringify(name)}]` : `'value'`})
return {
  actual: [await options.loader(), await render('component'), await render('errorComponent')],
  expected: [value, '<p>' + value + '</p>', '<p>' + value + '</p>'],
}`,
      declaration === undefined && name !== 'window'
        ? { before: `globalThis[${JSON.stringify(name)}] = 'value'` }
        : {},
    )
  }

  /** The top-level bindings a served module declares (an independent parse). */
  function topLevelNames(code: string) {
    const names = new Set<string>()
    const { program } = parseSync('module.js', code, { sourceType: 'module' })
    const addPattern = (pattern: any): void => {
      if (!pattern) {
        return
      }
      switch (pattern.type) {
        case 'Identifier':
          names.add(pattern.name)
          break
        case 'ObjectPattern':
          for (const property of pattern.properties) {
            addPattern(
              property.type === 'RestElement'
                ? property.argument
                : property.value,
            )
          }
          break
        case 'ArrayPattern':
          pattern.elements.forEach(addPattern)
          break
        case 'AssignmentPattern':
          addPattern(pattern.left)
          break
        case 'RestElement':
          addPattern(pattern.argument)
          break
      }
    }
    const addStatement = (statement: any): void => {
      if (!statement) {
        return
      }
      switch (statement.type) {
        case 'ImportDeclaration':
          for (const specifier of statement.specifiers) {
            names.add(specifier.local.name)
          }
          break
        case 'VariableDeclaration':
          for (const declarator of statement.declarations) {
            addPattern(declarator.id)
          }
          break
        case 'FunctionDeclaration':
        case 'ClassDeclaration':
          if (statement.id) {
            names.add(statement.id.name)
          }
          break
        case 'ExportNamedDeclaration':
        case 'ExportDefaultDeclaration':
          addStatement(statement.declaration)
          break
      }
    }
    program.body.forEach(addStatement)
    return names
  }

  // main: a route file binding named like a name the compiled modules
  // introduce (beyond the untouched file's; `__vite__` is Vite's) loses its
  // value (SPEC G9, §5.1).
  test('route file bindings named like what the compiled modules introduce keep their values', async () => {
    const code = nameRoute('userValue', `const userValue = 'value'`)
    const route = await loadRoute(code, {
      hmr: true,
      files: {
        // The same file untouched, with a component React Refresh registers
        'control.tsx': `${code}export function RefreshProbe() {\n  return null\n}\n`,
      },
    })
    const { modules } = await route.modules()
    const untouched = topLevelNames(await route.transform('/control.tsx'))
    const introduced = new Set<string>()
    for (const served of Object.values(modules)) {
      for (const name of topLevelNames(served)) {
        if (!untouched.has(name) && !name.startsWith('__vite__')) {
          introduced.add(name)
        }
      }
    }
    // (A compiler that introduces no top-level name has nothing to lose.)
    const lost: Array<string> = []
    for (const name of [...introduced].sort()) {
      try {
        const { actual, expected } = await readName(
          name,
          `const ${name} = 'value'`,
        )
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          lost.push(name)
        }
      } catch {
        lost.push(name)
      }
    }
    expect(lost).toEqual([])
  })

  // The code splitter imports `lazyRouteComponent` and `lazyFn` itself.
  test.each([
    {
      name: 'lazyRouteComponent',
      option: `pendingComponent: lazyRouteComponent(() => import('./spinner'))`,
      read: `await render('pendingComponent')`,
      expected: 'spinner',
    },
    {
      name: 'lazyFn',
      option: `loader: lazyFn(() => import('./load-data'), 'loadData')`,
      read: `await options.loader()`,
      expected: 'data',
    },
  ])(
    'a route file that imports $name from the router package keeps working next to split options',
    async ({ name, option, read, expected }) => {
      const route = await loadRoute(
        `import { createFileRoute, ${name} } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  ${option},
  component: () => <p>page</p>,
  errorComponent: () => <p>error</p>,
})
`,
        {
          files: {
            'spinner.tsx': `export default function Spinner() {\n  return 'spinner'\n}\n`,
            'load-data.ts': `export const loadData = () => 'data'\n`,
          },
        },
      )
      await expectValidModules(route)
      expect([
        await route.isLazy('component'),
        ...(await route.run<Array<unknown>>(`return [
  ${read},
  await render('component'),
  await render('errorComponent'),
]`)),
      ]).toEqual([true, expected, '<p>page</p>', '<p>error</p>'])
    },
  )
})
