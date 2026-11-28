/**
 * Known route HMR bugs of main in the modules compiled for development, each
 * pinned fixed (oracle/KNOWN-BUGS.md). Edits: integration/route-hmr-browser*.
 */
import { parseSync } from 'vite'
import { describe, expect, test } from 'vitest'
import { expectValidModules, head, loadRoute } from './route-app'
import type { ESTree } from 'vite'

/** Top-level names a module declares (an independent parse). */
function topLevelNames(code: string) {
  const { program } = parseSync('module.js', code, { sourceType: 'module' })
  const names = new Set<string>()
  const addPattern = (pattern: ESTree.Node | null | undefined): void => {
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
        pattern.elements.forEach((element) => addPattern(element))
        break
      case 'RestElement':
        addPattern(pattern.argument)
        break
      case 'AssignmentPattern':
        addPattern(pattern.left)
        break
    }
  }
  const addDeclaration = (node: ESTree.Node | null | undefined): void => {
    if (!node) {
      return
    }
    if (node.type === 'VariableDeclaration') {
      node.declarations.forEach((declarator) => addPattern(declarator.id))
    } else if (
      (node.type === 'FunctionDeclaration' ||
        node.type === 'ClassDeclaration') &&
      node.id
    ) {
      names.add(node.id.name)
    }
  }
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      statement.specifiers.forEach((specifier) =>
        names.add(specifier.local.name),
      )
    } else if (
      statement.type === 'ExportNamedDeclaration' ||
      statement.type === 'ExportDefaultDeclaration'
    ) {
      addDeclaration(statement.declaration as ESTree.Node)
    } else {
      addDeclaration(statement)
    }
  }
  return names
}

describe('generated code', () => {
  // main: the HMR binding replacing `component` is declared after the
  // options object (TDZ ReferenceError).
  test.each([
    {
      name: 'an unsplittable root route',
      code: `import { createRootRoute, Outlet } from '@tanstack/react-router'
const options = {
  component: () => <Outlet />,
}
export const Route = createRootRoute(options)`,
    },
    {
      name: 'a split file route',
      code: `${head}const options = {
  component: () => <p>home</p>,
}
export const Route = createFileRoute('/')(options)`,
    },
  ])(
    'route options in a variable ($name) evaluate to a route with a component',
    async ({ code }) => {
      const route = await loadRoute(code, { hmr: true })
      expect(await route.run(`return typeof options.component`)).toBe(
        'function',
      )
    },
  )

  /**
   * `hot` and every top-level name the route module declares with HMR and not
   * without it, except those the tools add to any module (Vite, React Refresh).
   */
  async function candidateNames(autoCodeSplitting: boolean) {
    const code = `${head}const marker = 'marker'
export const Route = createFileRoute('/')({
  component: () => <p>{marker}</p>,
})`
    const pluginOptions = { autoCodeSplitting }
    const hmr = await loadRoute(code, {
      hmr: true,
      pluginOptions,
      files: {
        'widgets.tsx': ['A', 'B', 'C', 'D']
          .map((name) => `export function ${name}() { return <p>${name}</p> }`)
          .join('\n'),
      },
    })
    const withHmr = await hmr.transform()
    // Vite numbers its CommonJS interop bindings by import position
    const tool = (name: string) =>
      name.replace(/^__vite__cjsImport\d+_/, '__vite__cjsImport_')
    const tools = new Set(
      [...topLevelNames(await hmr.transform('/widgets.tsx'))].map(tool),
    )
    const without = topLevelNames(
      await (await loadRoute(code, { hmr: false, pluginOptions })).transform(),
    )
    return [
      ...new Set([
        'hot',
        ...[...topLevelNames(withHmr)].filter(
          (name) => !without.has(name) && !tools.has(tool(name)),
        ),
      ]),
    ]
  }

  // main: an injected `const hot = import.meta.hot` collides with the user's
  // (Duplicate declaration "hot").
  test.each([
    { name: 'a constant', keyword: 'const', exported: false, split: true },
    {
      name: 'an exported constant',
      keyword: 'export const',
      exported: true,
      split: true,
    },
    {
      name: 'a constant, unsplit',
      keyword: 'const',
      exported: false,
      split: false,
    },
  ])(
    'a user binding named hot ($name) does not collide with the injected HMR code',
    async ({ keyword, exported, split }) => {
      const results: Record<string, unknown> = {}
      for (const name of await candidateNames(split)) {
        const route = await loadRoute(
          `${head}${keyword} ${name} = 'hot'
export const Route = createFileRoute('/')({
  component: () => <p>{${name}}</p>,
})`,
          {
            hmr: true,
            pluginOptions: { autoCodeSplitting: split },
            files: exported
              ? { 'importer.ts': `export { ${name} } from './route'\n` }
              : {},
          },
        )
        try {
          await expectValidModules(route)
          results[name] = await route.run(`return [
  await render('component'),
  ${exported ? `(await app('importer.ts'))[${JSON.stringify(name)}]` : `'hot'`},
]`)
        } catch (error) {
          results[name] = String(error).split('\n')[0]
        }
      }
      expect(results).toEqual(
        Object.fromEntries(
          Object.keys(results).map((name) => [name, ['<p>hot</p>', 'hot']]),
        ),
      )
    },
  )

  /** `./state`: `init` returns its argument and counts its calls. */
  const state = {
    'state.ts': `export let inits = 0
export const init = (value: number) => {
  inits++
  return value
}
`,
  }

  /**
   * Two renders of a `page` shared by `component` and `sharedWith`, `init`'s
   * call count, and whether each split option it is loads on demand.
   */
  async function renderSharedComponent(
    declaration: string,
    sharedWith: 'notFoundComponent' | 'loader' = 'notFoundComponent',
  ) {
    const route = await loadRoute(
      `${head}import { init } from './state'
let renders = init(0)
${declaration}
export const Route = createFileRoute('/')({
  component: page,
  ${sharedWith === 'loader' ? 'loader: () => page.name' : 'notFoundComponent: page'},
})`,
      // Its own dev server: a save racing a pre-transform loads a second
      // instance of the shared module (vitejs/vite#24142).
      { hmr: true, files: state, fresh: true },
    )
    const lazy = [await route.isLazy('component')]
    if (sharedWith === 'notFoundComponent') {
      lazy.push(await route.isLazy('notFoundComponent'))
    }
    const rendered = await route.run<Array<unknown>>(`return [
  await render('component'),
  await render(${JSON.stringify(sharedWith === 'loader' ? 'component' : 'notFoundComponent')}),
  (await app('state.ts')).inits,
]`)
    return [...rendered, ...lazy]
  }

  // main: the chunk exports `SplitComponent`, which nothing declares.
  test('a lowercase function component split into two chunks renders with the module state they share', async () => {
    expect(
      await renderSharedComponent(`function page() {
  renders++
  return <p>{renders}</p>
}`),
    ).toEqual(['<p>1</p>', '<p>2</p>', 1, true, true])
  })

  // SPEC J2.4, G1; main: the function's chunk fails as above
  test.each([
    {
      kind: 'arrow',
      declaration: `const page = () => {
  renders++
  return <p>{renders}</p>
}`,
    },
    {
      kind: 'function',
      declaration: `function page() {
  renders++
  return <p>{renders}</p>
}`,
    },
  ])(
    'a lowercase $kind component shared with the loader renders with the module state it shares',
    async ({ declaration }) => {
      expect(await renderSharedComponent(declaration, 'loader')).toEqual([
        '<p>1</p>',
        '<p>2</p>',
        1,
        true,
      ])
    },
  )

  // main: the same failure (#8504)
  test('a lowercase function component that is also the unsplit pendingComponent renders as both', async () => {
    const route = await loadRoute(
      `${head}function page() {
  return <p>hi</p>
}
export const Route = createFileRoute('/')({ component: page, pendingComponent: page })`,
      { hmr: true },
    )
    await expectValidModules(route)
    expect(
      await route.run(
        `return [await render('component'), await render('pendingComponent')]`,
      ),
    ).toEqual(['<p>hi</p>', '<p>hi</p>'])
  })

  /** `makeHelpers` and `make` count their calls. */
  const helpers = {
    'helpers.tsx': `export let calls = 0
export const makeHelpers = () => {
  calls++
  return { read: () => 'MARK_READ', render: () => <p>rendered</p> }
}
export const make = () => {
  calls++
  return () => <p>made</p>
}
`,
  }

  // SPEC G1, J2.4. main: React HMR renames the unsplit option's binding after
  // the split, so the destructuring declares `read` twice (#8455).
  test('a destructured binding that the loader, the split component and the unsplit pendingComponent share works and is created once', async () => {
    const route = await loadRoute(
      `${head}import { makeHelpers } from './helpers'
const { read, render } = makeHelpers()
export const Route = createFileRoute('/')({
  loader: () => read(),
  component: () => render(),
  pendingComponent: render,
})`,
      { hmr: true, files: helpers },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  await (await load('loader'))(),
  await render('component'),
  await render('pendingComponent'),
  (await app('helpers.tsx')).calls,
]`),
    ).toEqual(['MARK_READ', '<p>rendered</p>', '<p>rendered</p>', 1])
  })

  // SPEC G1, J2.4
  test('a lowercase component created by a call that the split component and the unsplit pendingComponent share is created once', async () => {
    const route = await loadRoute(
      `${head}import { make } from './helpers'
const page = make()
export const Route = createFileRoute('/')({ component: page, pendingComponent: page })`,
      { hmr: true, files: helpers },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  await render('component'),
  await render('pendingComponent'),
  (await app('helpers.tsx')).calls,
]`),
    ).toEqual(['<p>made</p>', '<p>made</p>', 1])
  })

  // main: the same rename; the initializer runs twice.
  test('a lowercase component created by a call that the loader, the split component and the unsplit pendingComponent share is created once', async () => {
    const route = await loadRoute(
      `${head}import { make } from './helpers'
const page = make()
export const Route = createFileRoute('/')({
  loader: () => typeof page,
  component: () => <div>{page()}</div>,
  pendingComponent: page,
})`,
      { hmr: true, files: helpers },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  await (await load('loader'))(),
  await render('component'),
  await render('pendingComponent'),
  (await app('helpers.tsx')).calls,
]`),
    ).toEqual(['function', '<div><p>made</p></div>', '<p>made</p>', 1])
  })

  // main: the component moves to its chunk and the export list stays
  // (Export 'page' is not defined).
  test('a component exported by an export list renders for a module importing it and as the route component', async () => {
    const route = await loadRoute(
      `${head}const page = () => <p>hi</p>
export { page }
export const Route = createFileRoute('/')({ component: page })`,
      {
        hmr: true,
        files: { 'importer.ts': `export { page } from './route'\n` },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`return [
  await render('component'),
  await renderComponent((await app('importer.ts')).page),
]`),
    ).toEqual(['<p>hi</p>', '<p>hi</p>'])
  })
})
