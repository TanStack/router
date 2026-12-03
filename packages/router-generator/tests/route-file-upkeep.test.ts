/**
 * Route file upkeep: the generator gives each route file the id of its path
 * and the constructor of its kind, imported from the router package, and
 * changes nothing else (`expectOnlyOwnedEdits`, SPEC J1.2).
 */
import path from 'node:path'
import { describe, expect } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  captureDiagnostics,
  expectNoProblems,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import { generate, read, rootRoute } from './app'
import { expectOnlyOwnedEdits } from './owned-edits'
import { routeCallOf } from './route-id'
import { test as base } from './test'
import type { Fixtures } from './test'
import type { Config } from '../src'

const routerPackage = '@tanstack/react-router'
const router = `'${routerPackage}'`

/** How the real router loads the tree: `{ fails }` names the error. */
type TreeLoad = 'loads' | { fails: string }

/** Generates an app holding `src/routes/<file>` and loads its tree as `tree` says. */
const upkeeper =
  ({ createApp, routesOf }: Pick<Fixtures, 'createApp' | 'routesOf'>) =>
  async (
    file: string,
    source: string,
    config: Partial<Config> = {},
    otherFiles: Record<string, string> = {},
    { reportAllowed = false, tree = 'loads' as TreeLoad } = {},
  ) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      [`src/routes/${file}`]: source,
      ...otherFiles,
    })
    let error: unknown
    let routes: Record<string, string | null> | undefined
    const { diagnostics } = await captureDiagnostics(async () => {
      let treeFile: string
      try {
        treeFile = (await generate(root, { disableLogging: false, ...config }))
          .generatedRouteTree
      } catch (e) {
        if (!reportAllowed || tree !== 'loads') {
          throw e
        }
        error = e
        return
      }
      if (tree === 'loads') {
        routes = await routesOf(treeFile)
      } else {
        await expect(routesOf(treeFile)).rejects.toThrow(tree.fails)
      }
    })
    return {
      root,
      file: path.join(root, 'src/routes', file),
      written: await read(root, `src/routes/${file}`),
      diagnostics,
      error,
      routes,
    }
  }

/** The run failed naming the file, or warned naming it. */
function expectReported(
  { root, file, error, diagnostics }: Awaited<ReturnType<Upkeep>>,
  at?: { position: ReturnType<typeof diagnosticPosition> },
) {
  expectDiagnostic(error === undefined ? diagnostics : diagnosticsOf(error), {
    severity: error === undefined ? 'warning' : 'error',
    file,
    root,
    ...at,
  })
}

const routeFileCheck =
  ({ evaluateModule }: Pick<Fixtures, 'evaluateModule'>) =>
  async (
    written: string,
    {
      id,
      createdWith = 'createFileRoute',
      source,
      fileName,
    }: {
      id: string
      createdWith?: 'createFileRoute' | 'createLazyFileRoute'
      source: string
      fileName?: string
    },
  ) => {
    const { exports, router: routerExports } = await evaluateModule(
      written,
      fileName,
    )
    expect(exports.Route).toBeInstanceOf(
      createdWith === 'createLazyFileRoute'
        ? routerExports.LazyRoute
        : routerExports.Route,
    )
    expect(routeCallOf(written, fileName)).toEqual({
      constructor: createdWith,
      id,
    })
    expectOnlyOwnedEdits(source, written, fileName)
    return exports
  }

type Upkeep = ReturnType<typeof upkeeper>

const test = base.extend<{
  upkeep: Upkeep
  upkeepOrReport: (
    file: string,
    source: string,
    tree: TreeLoad,
    otherFiles?: Record<string, string>,
  ) => ReturnType<Upkeep>
  expectRouteFile: ReturnType<typeof routeFileCheck>
}>({
  upkeep: ({ createApp, routesOf }, use) =>
    use(upkeeper({ createApp, routesOf })),
  upkeepOrReport: ({ upkeep }, use) =>
    use((file, source, tree, otherFiles = {}) =>
      upkeep(file, source, {}, otherFiles, { reportAllowed: true, tree }),
    ),
  expectRouteFile: ({ evaluateModule }, use) =>
    use(routeFileCheck({ evaluateModule })),
})

const keptUp = async (
  { source }: { source: string },
  {
    expectRouteFile,
    upkeep,
  }: { expectRouteFile: ReturnType<typeof routeFileCheck>; upkeep: Upkeep },
) => {
  await expectRouteFile((await upkeep('new.tsx', source)).written, {
    id: '/new',
    source,
  })
}

const NEW_ROUTES = {
  __root__: 'routes/__root.tsx',
  '/new': 'routes/new.tsx',
}

describe('route ids the generator fixes', () => {
  test.for([
    {
      name: 'options wrapped in `as any`',
      call: `createFileRoute('/old')({ component: Page } as any)`,
    },
    {
      name: 'options wrapped in `satisfies`',
      call: `createFileRoute('/old')({ component: Page } satisfies object)`,
    },
    {
      name: 'a double-quoted id',
      call: `createFileRoute("/old")({ component: Page })`,
    },
  ])(
    'a route file with $name gets its id fixed',
    async ({ call }, { expectRouteFile, upkeep }) => {
      const source = `import { createFileRoute } from ${router}

const Page = () => null
export const Route = ${call}
`
      const { written, routes } = await upkeep('new.tsx', source)

      await expectRouteFile(written, {
        id: '/new',
        source,
      })
      expect(routes).toEqual(NEW_ROUTES)
    },
  )

  test.for(
    [
      {
        name: 'an aliased Route export',
        body: `const NewRoute = createFileRoute('/old')({})
export { NewRoute as Route }
`,
      },
      {
        name: 'an export list of a Route declared before',
        body: `const Route = createFileRoute('/old')({})
export { Route }
`,
      },
      {
        name: 'another call with a path argument before it',
        body: `const otherPath = encodeURI('/other')
export const Route = createFileRoute('/old')({})
export const other = otherPath
`,
      },
    ].map(({ name, body }) => ({
      name,
      source: `import { createFileRoute } from ${router}\n\n${body}`,
    })),
  )('a route file with $name gets the id of its Route fixed', keptUp)

  // TanStack/router#7341
  test('a .ts route file with angle-bracket type assertions gets its id fixed', async ({
    expectRouteFile,
    upkeep,
  }) => {
    const source = `import { createFileRoute } from ${router}
const identity = <T>(value: T) => value
export const Route = createFileRoute('/old')({
  loader: () => <number>identity(<unknown>1),
})
`
    const { written, routes } = await upkeep('new.ts', source)

    await expectRouteFile(written, {
      id: '/new',
      source,
      fileName: 'new.ts',
    })
    expect(routes).toEqual({
      __root__: 'routes/__root.tsx',
      '/new': 'routes/new.ts',
    })
  })
})

describe('route files using the router package through a namespace import or without an id', () => {
  test.for([
    {
      name: 'a constructor call without an id',
      file: 'new.tsx',
      source: `import { createFileRoute } from ${router}

export const Route = createFileRoute()({})
`,
      createdWith: 'createFileRoute' as const,
      withId: (source: string) =>
        source.replace('createFileRoute()', "createFileRoute('/old')"),
    },
    {
      name: 'a namespace import, with another id',
      file: 'new.tsx',
      source: `import * as Router from ${router}

export const Route = Router.createFileRoute('/old')({})
`,
      createdWith: 'createFileRoute' as const,
    },
    {
      name: 'a namespace import, the lazy constructor in a route file',
      file: 'new.tsx',
      source: `import * as Router from ${router}

export const Route = Router.createLazyFileRoute('/new')({})
`,
      createdWith: 'createFileRoute' as const,
    },
    {
      name: 'a namespace import, the eager constructor in a lazy route file',
      file: 'new.lazy.tsx',
      source: `import * as Router from ${router}

export const Route = Router.createFileRoute('/old')({})
`,
      createdWith: 'createLazyFileRoute' as const,
    },
  ])(
    'a route file with $name gets its id and constructor',
    async (
      { file, source, createdWith, withId },
      { expectRouteFile, upkeep },
    ) => {
      const { written } = await upkeep(file, source)

      await expectRouteFile(written, {
        id: '/new',
        createdWith,
        source: withId ? withId(source) : source,
      })
    },
  )
})

describe('root route files', () => {
  test.for([
    {
      name: 'createRootRoute',
      source: `import { createRootRoute } from ${router}

export const Route = createRootRoute({})
`,
    },
    {
      name: 'createRootRouteWithContext',
      source: `import { createRootRouteWithContext } from ${router}

interface RouterContext {
  user?: string
}

export const Route = createRootRouteWithContext<RouterContext>()({})
`,
    },
    {
      name: 'an export list',
      source: `import { createRootRoute } from ${router}

const Route = createRootRoute()

export { Route }
`,
    },
  ])(
    'a root route file created with $name is left as it is',
    async ({ source }, { createApp, routesOf }) => {
      const root = await createApp({ 'src/routes/__root.tsx': source })
      const { generatedRouteTree } = await generate(root)

      expect(await read(root, 'src/routes/__root.tsx')).toBe(source)
      expect(await routesOf(generatedRouteTree)).toEqual({
        __root__: 'routes/__root.tsx',
      })
    },
  )
})

describe('root route files: diagnostics', () => {
  test('a root route file whose constructor has no options call is reported at the call', async ({
    createApp,
  }) => {
    const source = `import { createFileRoute } from ${router}
export const Route = createFileRoute('/')
`
    const root = await createApp({ 'src/routes/__root.tsx': source })
    const { diagnostics } = await captureDiagnostics(() =>
      generate(root, { disableLogging: false }),
    )
    expectDiagnostic(diagnostics, {
      severity: 'warning',
      file: path.join(root, 'src/routes/__root.tsx'),
      root,
      position: diagnosticPosition(source, "'/'"),
    })
  })
})

describe('route constructors', () => {
  test.for([
    {
      name: 'only the lazy constructor imported',
      source: `import { createLazyFileRoute } from ${router}

export const Route = createLazyFileRoute('/new')({})
`,
    },
    {
      name: 'a semicolon-terminated import',
      source: `import { createLazyFileRoute } from ${router};

export const Route = createLazyFileRoute('/old')({});
`,
    },
    {
      name: 'a type specifier in the import',
      source: `import { type LinkProps, createLazyFileRoute } from ${router}

export type Props = LinkProps
export const Route = createLazyFileRoute('/old')({})
`,
    },
  ])(
    'a route file created with createLazyFileRoute gets createFileRoute, with $name',
    keptUp,
  )

  test.for([
    {
      name: 'no router import',
      lazy: false,
      source: `export const Route = createFileRoute('/new')({})\n`,
    },
    {
      name: 'a stale import of the other constructor',
      lazy: false,
      source: `import { createFileRoute } from ${router}
import { createLazyFileRoute } from ${router}
export const Route = createFileRoute('/new')({})
`,
    },
    {
      name: 'a stale import of the other constructor next to another import',
      lazy: false,
      source: `import { Link, createFileRoute, createLazyFileRoute } from ${router}
export const link = Link
export const Route = createFileRoute('/new')({})
`,
    },
    {
      name: 'only the other constructor imported',
      lazy: false,
      source: `import { createLazyFileRoute } from ${router}
export const Route = createFileRoute('/new')({})
`,
    },
    {
      name: 'the lazy constructor imported and createFileRoute called',
      lazy: true,
      source: `import { createLazyFileRoute } from ${router}
export const Route = createFileRoute('/new')({})
`,
    },
    {
      name: 'a multi-line import of createFileRoute in a lazy route file',
      lazy: true,
      source: `import {
  Link,
  createFileRoute,
} from ${router}

export const Route = createFileRoute('/new')({
  component: () => Link,
})
`,
    },
  ])(
    'a route file whose id is right gets the right constructor, with $name',
    async ({ lazy, source }, { expectRouteFile, upkeep }) => {
      const createdWith = lazy ? 'createLazyFileRoute' : 'createFileRoute'
      const { written } = await upkeep(
        lazy ? 'new.lazy.tsx' : 'new.tsx',
        source,
      )

      await expectRouteFile(written, {
        id: '/new',
        createdWith,
        source,
      })
    },
  )
})

describe('route constructors of the root and of file routes', () => {
  test.for([
    {
      name: 'createRootRoute',
      source: `import { createRootRoute } from ${router}

export const Route = createRootRoute({ component: () => 'new page' })
`,
      call: 'createRootRoute(',
    },
    {
      name: 'createRootRouteWithContext',
      source: `import { createRootRouteWithContext } from ${router}

interface RouterContext {
  user?: string
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => 'new page',
})
`,
      call: 'createRootRouteWithContext<RouterContext>()',
    },
  ])(
    'a route file created with $name gets createFileRoute with its id',
    async ({ source, call }, { expectRouteFile, upkeep }) => {
      const { written, routes } = await upkeep('new.tsx', source)

      const exports = await expectRouteFile(written, {
        id: '/new',
        source: source.replace(
          call,
          call.endsWith('(')
            ? `createFileRoute('/new')(`
            : `createFileRoute('/new')`,
        ),
      })
      expect(exports.Route.options.component()).toBe('new page')
      expect(routes).toEqual(NEW_ROUTES)
    },
  )

  test.for([
    {
      name: 'createFileRoute',
      source: `import { createFileRoute } from ${router}

export const Route = createFileRoute('/')({ component: () => 'root page' })
`,
      call: `createFileRoute('/')`,
    },
    {
      name: 'createLazyFileRoute',
      source: `import { createLazyFileRoute } from ${router}

export const Route = createLazyFileRoute('/__root')({
  component: () => 'root page',
})
`,
      call: `createLazyFileRoute('/__root')`,
    },
  ])(
    'a root route file created with $name gets createRootRoute',
    async ({ source, call }, { createApp, evaluateModule, routesOf }) => {
      const root = await createApp({ 'src/routes/__root.tsx': source })
      const { generatedRouteTree } = await generate(root)
      const written = await read(root, 'src/routes/__root.tsx')

      const { exports, router: routerExports } = await evaluateModule(written)
      expect(exports.Route).toBeInstanceOf(routerExports.RootRoute)
      expect(exports.Route.options.component()).toBe('root page')
      expect(routeCallOf(written)).toEqual({
        constructor: 'createRootRoute',
        id: undefined,
      })
      expectOnlyOwnedEdits(source.replace(call, 'createRootRoute'), written)
      expect(await routesOf(generatedRouteTree)).toEqual({
        __root__: 'routes/__root.tsx',
      })
    },
  )
})

describe('a constructor of the other kind with an id that is not a string literal', () => {
  test.for([
    {
      name: 'createLazyFileRoute in a route file',
      fileName: 'new.tsx',
      from: 'createLazyFileRoute',
      to: 'createFileRoute',
    },
    {
      name: 'createFileRoute in a lazy route file',
      fileName: 'new.lazy.tsx',
      from: 'createFileRoute',
      to: 'createLazyFileRoute',
    },
  ] as const)(
    '$name gets the constructor of its kind, and its id is reported once, at its position',
    async ({ fileName, from, to }, { evaluateModule, upkeep }) => {
      const source = `import { ${from} } from ${router}

const routeId = '/new'
export const Route = ${from}(routeId)({ component: () => 'new page' })
`
      const { root, file, written, diagnostics } = await upkeep(
        fileName,
        source,
      )

      const { exports, router: routerExports } = await evaluateModule(
        written,
        fileName,
      )
      expect(exports.Route).toBeInstanceOf(
        to === 'createLazyFileRoute'
          ? routerExports.LazyRoute
          : routerExports.Route,
      )
      expect(exports.Route.options.component()).toBe('new page')
      expect(routeCallOf(written, fileName).constructor).toBe(to)
      expectOnlyOwnedEdits(source, written, fileName)
      expectDiagnostic(diagnostics, {
        severity: 'warning',
        file,
        root,
        position: diagnosticPosition(written, 'routeId)'),
        times: 1,
      })
    },
  )
})

describe('missing route constructor imports', () => {
  test.for([
    {
      name: 'LF line endings',
      source: "// a\nexport const Route = createFileRoute('/old')({})\n",
    },
    {
      name: 'CRLF line endings',
      source: "// a\r\nexport const Route = createFileRoute('/old')({})\r\n",
    },
    {
      name: 'a single line',
      source: "export const Route = createFileRoute('/old')({})",
    },
    {
      name: 'an import of another package',
      source: `import { useState } from 'react'

export const state = useState
export const Route = createFileRoute('/old')({})
`,
    },
  ])('a route file without the constructor import gets it, with $name', keptUp)

  test.for(
    [
      {
        name: 'an aliased import of the constructor',
        imports: `import { createFileRoute as cfr } from ${router}`,
        uses: 'cfr',
      },
      {
        name: 'two aliases of another router export',
        imports: `import { Link as Primary, Link as Secondary } from ${router}`,
        uses: 'Primary, Secondary',
      },
      {
        name: 'a namespace import',
        imports: `import * as Router from ${router}
import { Link } from ${router}`,
        uses: 'Router.Link, Link',
      },
      {
        name: 'a namespace import, in a file using semicolons',
        imports: `import * as Router from ${router};`,
        uses: 'Router',
      },
    ].map(({ name, imports, uses }) => ({
      name,
      source: `${imports}
export const uses = [${uses}]
export const Route = createFileRoute('/old')({})
`,
    })),
  )(
    'a route file calling createFileRoute next to $name gets it bound once',
    keptUp,
  )

  test.for([
    {
      name: 'an inline type specifier in a declaration with the other constructor',
      source: `import { type LinkProps, createLazyFileRoute } from ${router}
import { createFileRoute } from ${router}
export type Props = LinkProps
export const Route = createFileRoute('/old')({})
`,
    },
    {
      name: 'a type-only declaration next to a missing constructor import',
      source: `import type { LinkProps } from ${router}
export type Props = LinkProps
export const Route = createFileRoute('/old')({})
`,
    },
  ])('type imports stay type-only: $name', keptUp)
  test.for([
    {
      name: 'a directive',
      source: `'use client'\nexport const Route = createFileRoute('/old')({})\n`,
      head: `'use client'\n`,
    },
    // (a comment on the directive's line stays on it)
    {
      name: 'a directive with a comment after it',
      source: `'use client' // keep client\nexport const Route = createFileRoute('/old')({})\n`,
      head: `'use client' // keep client\n`,
    },
    {
      name: 'a license comment',
      source: `/*! (c) the app */\nexport const Route = createFileRoute('/old')({})\n`,
      head: `/*! (c) the app */\n`,
    },
    {
      name: 'a JSX pragma',
      source: `/** @jsxImportSource preact */\nexport const Route = createFileRoute('/old')({})\n`,
      head: `/** @jsxImportSource preact */\n`,
    },
    // TypeScript reads a file directive only above the first statement.
    {
      name: 'a @ts-nocheck comment and an import',
      source: `// @ts-nocheck\nimport { useState } from 'react'\nexport const state = useState\nexport const Route = createFileRoute('/old')({})\n`,
      head: `// @ts-nocheck\n`,
    },
    {
      name: 'a @ts-nocheck comment and the route',
      source: `// @ts-nocheck\nexport const Route = createFileRoute('/old')({})\n`,
      head: `// @ts-nocheck\n`,
    },
    {
      name: 'a @ts-check comment and an import',
      source: `// @ts-check\nimport { useState } from 'react'\nexport const state = useState\nexport const Route = createFileRoute('/old')({})\n`,
      head: `// @ts-check\n`,
    },
    {
      name: 'an upper-case @TS-NOCHECK comment and an import',
      source: `// @TS-NOCHECK\nimport { useState } from 'react'\nexport const state = useState\nexport const Route = createFileRoute('/old')({})\n`,
      head: `// @TS-NOCHECK\n`,
    },
    // A suppression comment stays on the statement it applies to.
    {
      name: 'a suppression comment naming @ts-check on the first statement',
      source: `// @ts-expect-error: unlike @ts-check, this one line\nexport const count: number = 'one'\nexport const Route = createFileRoute('/old')({})\n`,
      head: '',
      attached: `// @ts-expect-error: unlike @ts-check, this one line\nexport const count`,
    },
    {
      name: 'a suppression comment naming @jsx on the first statement',
      source: `// @ts-expect-error The @jsx option does not type this value\nexport const count: number = 'one'\nexport const Route = createFileRoute('/old')({})\n`,
      head: '',
      attached: `// @ts-expect-error The @jsx option does not type this value\nexport const count`,
    },
    {
      name: 'a suppression comment and a blank line before the first statement',
      source: `// @ts-ignore\n\nexport const count: number = 'one'\nexport const Route = createFileRoute('/old')({})\n`,
      head: '',
      attached: `// @ts-ignore\n\nexport const count`,
    },
    // (TypeScript reads a block comment's last line too)
    {
      name: 'a block suppression comment and a blank line before the first statement',
      source: `/* @ts-expect-error */\n\nexport const count: number = 'one'\nexport const Route = createFileRoute('/old')({})\n`,
      head: '',
      attached: `/* @ts-expect-error */\n\nexport const count`,
    },
    ...(['\n', '\r\n'] as const).map((nl) => ({
      name: `a suppression comment and its explanation, with ${nl === '\n' ? 'LF' : 'CRLF'} line endings`,
      source: [
        '// @ts-expect-error -- deliberately wrong',
        '// an ordinary explanation',
        "export const count: number = 'one'",
        "export const Route = createFileRoute('/old')({})",
        '',
      ].join(nl),
      head: '',
      attached: [
        '// @ts-expect-error -- deliberately wrong',
        '// an ordinary explanation',
        'export const count',
      ].join(nl),
    })),
    {
      name: 'a directive and a suppression comment, with CR line endings',
      source: `'use client'\r// @ts-expect-error\rexport const count: number = 'one'\rexport const Route = createFileRoute('/old')({})\r`,
      head: `'use client'\r`,
      attached: `// @ts-expect-error\rexport const count`,
    },
    {
      name: 'a triple-slash reference and an import',
      source: `/// <reference types="vite/client" />\nimport { useState } from 'react'\nexport const state = useState\nexport const Route = createFileRoute('/old')({})\n`,
      head: `/// <reference types="vite/client" />\n`,
    },
    {
      name: 'a directive and the doc comment of the route',
      source: `'use client'\n/** The page of the app. */\nexport const Route = createFileRoute('/old')({})\n`,
      head: `'use client'\n`,
      attached: `/** The page of the app. */\nexport const Route`,
    },
    {
      name: 'the doc comment of the route',
      source: `/** The page of the app. */\nexport const Route = createFileRoute('/old')({})\n`,
      head: '',
      attached: `/** The page of the app. */\nexport const Route`,
    },
  ])(
    'a route file starting with $name keeps it in place when it gets the constructor import',
    async ({ source, head, attached }, { expectRouteFile, upkeep }) => {
      const { written } = await upkeep('new.tsx', source)

      await expectRouteFile(written, {
        id: '/new',
        source,
      })
      expect(written.startsWith(`${head}import { createFileRoute }`)).toBe(true)
      if (attached) {
        expect(written).toContain(attached)
      }
    },
  )
  // Whole file compared: owned-edits.ts ignores blank lines next to imports.
  test.for([
    { name: 'a @ts-nocheck comment', directive: '// @ts-nocheck' },
    {
      name: 'a triple-slash reference',
      directive: '/// <reference types="vite/client" />',
    },
  ])(
    'a route file starting with $name and a blank line keeps it in place when it gets the constructor import',
    async ({ directive }, { upkeep }) => {
      const { written } = await upkeep(
        'new.tsx',
        `${directive}\n\nexport const Route = createFileRoute('/old')({})\n`,
      )

      expect(written).toBe(
        `${directive}\n\nimport { createFileRoute } from ${router}\nexport const Route = createFileRoute('/new')({})\n`,
      )
    },
  )
})

describe('stale imports of the other constructor', () => {
  test.for([
    {
      name: 'CRLF line endings',
      source: [
        `import { createFileRoute } from ${router}`,
        `import { createLazyFileRoute } from ${router}`,
        '',
        "export const Route = createFileRoute('/old')({})",
      ].join('\r\n'),
    },
    {
      name: 'astral characters before them and in the route call',
      source: [
        '// 😀',
        `import { createLazyFileRoute } from ${router}`,
        `import { createFileRoute } from ${router}`,
        "export const Route = createFileRoute(/* 🚀 */ '/old')({})",
      ].join('\n'),
    },
    {
      name: 'trailing whitespace and a blank line after the stale import',
      source: `import { createFileRoute } from ${router}
import { createLazyFileRoute } from ${router} \t

export const Route = createFileRoute('/old')({})`,
    },
    {
      name: 'the stale import on the line of another import',
      source: `import { createLazyFileRoute } from ${router}; import { createFileRoute } from ${router}
export const Route = createFileRoute('/old')({})`,
    },
    {
      name: 'semicolon-terminated imports',
      source: `import { Link, createLazyFileRoute } from ${router};
import { createFileRoute } from ${router};
export const Route = createFileRoute('/old')({})
export const link = Link`,
    },
    {
      name: 'an import the upkeep does not need to change',
      source: `import {Link} from ${router}
import { createFileRoute, createLazyFileRoute } from ${router}
export const link = Link
export const Route = createFileRoute('/old')({})`,
    },
    {
      name: 'an aliased import of the constructor',
      source: `import { Link, createLazyFileRoute } from ${router}
import { createFileRoute as cfr } from ${router}
export const uses = [Link, cfr]
export const Route = createFileRoute('/old')({})`,
    },
  ])('a route file with $name gets its id fixed', keptUp)
})

// Recognition is by binding, not spelling (SPEC G15).
describe('look-alike route constructors', () => {
  const factory = `import { createFileRoute as routerFileRoute } from ${router}

export const createFileRoute = (id: any) => (options: any) =>
  routerFileRoute(id)({ pendingComponent: () => 'loading', ...options })
`

  test.for([
    {
      name: 'declared in the file',
      tree: 'loads' as const,
      source: `${factory.replace('export const', 'const')}
export const Route = createFileRoute('/old')({})
`,
    },
    {
      name: 'imported from another module of the app',
      tree: 'loads' as const,
      source: `import { createFileRoute } from './-factory'

export const Route = createFileRoute('/old')({})
`,
    },
  ])(
    'a createFileRoute $name keeps its meaning: the file is left as it is, or reported',
    async ({ source, tree }, { upkeepOrReport, withRouteTree }) => {
      const outcome = await upkeepOrReport('new.tsx', source, tree, {
        'src/routes/-factory.ts': factory,
      })
      const { root, written } = outcome

      expect(written).toBe(source)
      if (outcome.routes?.['/new'] === 'routes/new.tsx') {
        await withRouteTree(
          path.join(root, 'src/routeTree.gen.ts'),
          ({ router: liveRouter }) => {
            expect(
              liveRouter.routesById['/new']!.options.pendingComponent,
            ).toBeTypeOf('function')
          },
        )
        return
      }
      expectReported(outcome)
    },
  )

  test('a createFileRoute shadowing the router one in an inner scope is left alone while the Route is kept up', async ({
    expectRouteFile,
    upkeep,
  }) => {
    const source = `import { createFileRoute } from ${router}

function localRoute() {
  const createFileRoute = (id: string) => (options: object) => ({ id, options })
  return createFileRoute('/other')({})
}
export const local = localRoute()
export const Route = createFileRoute('/old')({})
`
    const { written } = await upkeep('new.tsx', source)

    const exports = await expectRouteFile(written, {
      id: '/new',
      source,
    })
    expect(exports.local.id).toBe('/other')
  })
})

describe('route files the generator does not rewrite', () => {
  test.for([
    {
      name: 'a Route from another module',
      tree: 'loads' as const,
      source: `import { postsRoute } from './-posts-route'
export const Route = postsRoute
`,
      helper: [
        'src/routes/-posts-route.tsx',
        `import { createFileRoute } from ${router}

export const postsRoute = createFileRoute('/new')({
  component: () => 'new page',
})
`,
      ] as const,
    },
    {
      name: 'a Route made by a route factory of the app',
      tree: 'loads' as const,
      source: `import { makeRoute } from './-make-route'
export const Route = makeRoute()({ component: () => 'new page' })
`,
      helper: [
        'src/routes/-make-route.tsx',
        `import { createFileRoute } from ${router}

export const makeRoute = () => createFileRoute('/new')
`,
      ] as const,
    },
  ])(
    '$name is left as it is and registered, or reported by name',
    async (
      { source, tree, helper: [helperFile, helperSource] },
      { upkeepOrReport, withRouteTree },
    ) => {
      const outcome = await upkeepOrReport('new.tsx', source, tree, {
        [helperFile]: helperSource,
      })
      const { root, written } = outcome

      expect(written).toBe(source)
      expect(await read(root, helperFile)).toBe(helperSource)
      if (outcome.routes?.['/new'] === 'routes/new.tsx') {
        await withRouteTree(
          path.join(root, 'src/routeTree.gen.ts'),
          async ({ renderAt }) => {
            expect(await renderAt('/new')).toContain('new page')
          },
        )
        return
      }
      expectReported(outcome)
    },
  )

  // SPEC J1.1: replacing the id or reporting the file are both correct.
  test.for([
    {
      name: 'a template literal id',
      tree: 'loads' as const,
      source: `import { createFileRoute } from ${router}
const Page = () => null
export const Route = createFileRoute(\`/old\`)({ component: Page })
`,
    },
    {
      name: 'an id read from a variable',
      tree: 'loads' as const,
      source: `import { createFileRoute } from ${router}
const routeId = '/old'
export const Route = createFileRoute(routeId)({})
`,
    },
    {
      name: 'an interpolated template literal id',
      tree: 'loads' as const,
      source: `import { createFileRoute } from ${router}
const x = 'old'
export const Route = createFileRoute(\`/\${x}\`)({})
`,
    },
  ])(
    'a route file with $name gets the literal id or is reported by name',
    async ({ source, tree }, { expectRouteFile, upkeepOrReport }) => {
      const outcome = await upkeepOrReport('new.tsx', source, tree)
      const { written } = outcome

      if (routeCallOf(written).id === '/new') {
        expect(outcome.error).toBeUndefined()
        await expectRouteFile(written, {
          id: '/new',
          source,
        })
        expect(outcome.routes).toEqual(NEW_ROUTES)
      } else {
        expectReported(outcome)
        expect(written).toBe(source)
      }
    },
  )

  test.for([
    {
      name: 'in parentheses',
      source: `import { createFileRoute } from ${router}
export const Route = createFileRoute(('/old'))({})
`,
      kept: `createFileRoute(('/new'))({})`,
    },
    {
      name: 'in a TypeScript assertion',
      source: `import { createFileRoute } from ${router}
export const Route = createFileRoute(('/old' as const))({})
`,
      kept: `createFileRoute(('/new' as const))({})`,
    },
  ])(
    'a route id $name gets the id of its path, nothing reported',
    async ({ source, kept }, { upkeep }) => {
      const { written, routes, diagnostics } = await upkeep('new.tsx', source)
      expectNoProblems(diagnostics)
      expect(written).toBe(
        source.replace(/createFileRoute\(.*\)\(\{\}\)/, kept),
      )
      expect(routes).toEqual(NEW_ROUTES)
    },
  )

  test('a parenthesised stale id of a call without the options call is reported by name', async ({
    upkeepOrReport,
  }) => {
    const outcome = await upkeepOrReport(
      'new.tsx',
      `import { createFileRoute } from ${router}
export const Route = createFileRoute(('/old'))
`,
      { fails: 'Route.update is not a function' },
    )
    expectReported(outcome)
    expect(
      [...diagnosticsOf(outcome.error), ...outcome.diagnostics]
        .map((d) => d.text)
        .join('\n'),
    ).toContain('without route options')
  })

  test.for([
    {
      name: 'a template literal id',
      id: '`/old`',
      tree: { fails: 'Route.update is not a function' },
    },
    {
      name: 'an interpolated template literal id',
      id: '`/${segment}`',
      tree: { fails: 'Route.update is not a function' },
    },
  ])(
    '$name of a call without the options call is reported at the id and kept',
    async ({ id, tree }, { upkeepOrReport }) => {
      const source = `import { createFileRoute } from ${router}
const segment = 'old'
export const Route = createFileRoute(${id})
`
      const outcome = await upkeepOrReport('new.tsx', source, tree)
      expect(outcome.written).toBe(source)
      expectReported(outcome, { position: diagnosticPosition(source, id) })
    },
  )

  test.for([
    {
      name: 'a createFileRoute call without the options call',
      tree: { fails: 'Route.update is not a function' },
      source: `import { createFileRoute } from ${router}
export const Route = createFileRoute('/old')
`,
    },
    {
      name: 'a createFileRoute call of its own id without the options call',
      tree: { fails: 'Route.update is not a function' },
      source: `import { createFileRoute } from ${router}
export const Route = createFileRoute('/new')
`,
    },
    {
      name: 'createFileRoute imported as a type only',
      tree: { fails: 'createFileRoute is not defined' },
      source: `import type { createFileRoute } from ${router}
export const Route = createFileRoute('/old')({})
`,
    },
    {
      name: 'an aliased createFileRoute call without the options call',
      tree: { fails: 'Route.update is not a function' },
      source: `import { createFileRoute as fileRoute } from ${router}
export const Route = fileRoute('/old')
`,
    },
  ])(
    'a route file with $name is reported by name',
    async ({ source, tree }, { upkeepOrReport }) => {
      expectReported(await upkeepOrReport('new.tsx', source, tree))
    },
  )

  test('an app helper named createFileRoute called without an options call is left alone, nothing reported', async ({
    upkeep,
  }) => {
    const source = `import { createFileRoute } from './-route-helper'
export const Route = createFileRoute('/old')
`
    const { root, file, written, diagnostics } = await upkeep(
      'new.tsx',
      source,
      {},
      {
        'src/routes/-route-helper.ts': `import { createFileRoute as routerFileRoute } from ${router}
export const createFileRoute = (id: any) =>
  routerFileRoute(id)({ component: () => 'new page' })
`,
      },
    )

    expect(written).toBe(source)
    expectNoDiagnostic(diagnostics, {
      severity: ['warning', 'error'],
      file,
      root,
    })
  })

  // Not a supported input (TS2345): reported, or repaired into the curried call.
  test.for([
    {
      name: 'options passed to createFileRoute directly',
      constructor: 'createFileRoute',
      tree: 'loads',
      source: `import { createFileRoute } from ${router}
export const Route = createFileRoute({ component: () => null })
`,
    },
    {
      name: 'options passed to createLazyFileRoute directly',
      constructor: 'createLazyFileRoute',
      tree: 'loads',
      fileName: 'new.lazy.tsx',
      source: `import { createLazyFileRoute } from ${router}
export const Route = createLazyFileRoute({ component: () => null })
`,
    },
  ] as const)(
    'a route file with $name is reported by name or repaired',
    async (
      { source, constructor, tree, fileName = 'new.tsx' },
      { expectRouteFile, upkeepOrReport },
    ) => {
      const outcome = await upkeepOrReport(fileName, source, tree)
      const { written } = outcome

      if (outcome.error === undefined && written !== source) {
        const exports = await expectRouteFile(written, {
          id: '/new',
          createdWith: constructor,
          source: source.replace(
            `${constructor}({`,
            `${constructor}('/new')({`,
          ),
          fileName,
        })
        expect(exports.Route.options.component()).toBeNull()
        expect(outcome.routes).toEqual({
          __root__: 'routes/__root.tsx',
          '/new':
            constructor === 'createLazyFileRoute' ? null : 'routes/new.tsx',
        })
        return
      }
      expectReported(outcome)
    },
  )
})
