/** Start compiler behaviour across one app's modules, re-export chains and call-expression forms. */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from './file-end'
import {
  callFromClient,
  callServerFnThroughCallers,
  createStartHost,
  fromPage,
  inPage,
  serveCase,
  serverFnUrls,
  settle,
  throwsError,
} from './regression-helpers'
import { shapeOf } from './page-values'
import {
  compiledLibraries,
  cycleModule,
  deeperChainModule,
  libraryChainRows,
  libraryPackages,
  reexportCycles,
} from './compiler-inputs'
import type { StartHost } from './start-host'
import type { PageSettled } from './regression-helpers'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() =>
    createStartHost({
      links: ['@tanstack/start-client-core'],
      files: libraryPackages,
      config: {
        optimizeDeps: { exclude: compiledLibraries },
        ssr: { noExternal: compiledLibraries },
      },
    }),
  )
}, 60_000)

async function settledInPage(
  served: Awaited<ReturnType<typeof serveCase>>,
  fn: string,
) {
  return fromPage(await inPage<PageSettled>(served, `return settle(${fn})`))
}

describe('several modules of one app, of different kinds, compile correctly', () => {
  test('modules with different kinds in one app', async () => {
    for (const [file, code, expression, expected] of [
      [
        'file1.ts',
        `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(() => 'hello')`,
        'typeof module.fn.url',
        'string',
      ],
      // The client middleware keeps no `.server()`.
      [
        'file2.ts',
        `import { createMiddleware } from '@tanstack/react-start'
export const mw = createMiddleware().server(({ next }) => {
  console.log('server only')
  return next()
})`,
        'module.mw.options.server === undefined',
        true,
      ],
      [
        'file3.ts',
        `import { createIsomorphicFn } from '@tanstack/react-start'
export const fn = createIsomorphicFn()
  .client(() => 'client-value')
  .server(() => 'server-value')`,
        'module.fn()',
        'client-value',
      ],
      [
        'file4.ts',
        `import { createServerOnlyFn } from '@tanstack/react-start'
export const fn = createServerOnlyFn(() => 'server only value')`,
        'module.fn()',
        throwsError,
      ],
      [
        'file5.ts',
        `import { createServerFn, createIsomorphicFn } from '@tanstack/react-start'
export const serverFn = createServerFn().handler(() => 'hello')
export const isoFn = createIsomorphicFn().client(() => 'client-iso')`,
        '[typeof module.serverFn.url, module.isoFn()]',
        ['string', 'client-iso'],
      ],
    ] as const) {
      const served = await serveCase(host, { [file]: code }, { file })
      expect(
        fromPage(
          await inPage<PageSettled>(
            served,
            `return settle(() => ${expression})`,
            { file },
          ),
        ),
      ).toEqual(expected)
    }
  })

  test('two modules of the same kind in one app', async () => {
    const first = await serveCase(
      host,
      {
        'first.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
export const fn1 = createIsomorphicFn().client(() => 'first')`,
      },
      { file: 'first.ts' },
    )
    const second = await serveCase(
      host,
      {
        'second.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
export const fn2 = createIsomorphicFn().client(() => 'second')`,
      },
      { file: 'second.ts' },
    )
    expect(
      await inPage(first, 'return module.fn1()', { file: 'first.ts' }),
    ).toBe('first')
    expect(
      await inPage(second, 'return module.fn2()', { file: 'second.ts' }),
    ).toBe('second')
  })
})

test('a server fn module importing an empty module compiles', async () => {
  // `./empty` was just emptied by the user; resolving `base` loads it (what is checked is the compiler's output)
  const startCase = await host.case({
    'empty.ts': '   \n\t  ',
    'module.tsx': `import { createServerFn } from '@tanstack/react-start'
import { base } from './empty'
export const other = base.handler(async () => 'not a server fn')
export const fn = createServerFn().handler(async () => 'server-secret')`,
  })
  const client = await startCase.served()
  // `base` is no server fn: its call runs on the client as written
  expect(client).not.toContain('server-secret')
  expect(client).toContain('not a server fn')
})

describe('calling result of createServerOnlyFn/createClientOnlyFn', () => {
  // the binding holds the factory's result, not a ServerOnlyFn

  test('invocation of createServerOnlyFn result is not treated as a candidate', async () => {
    // The handler reads the value the call returned.
    const served = await serveCase(host, {
      'module.tsx': `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'

const createRandomNumber = createServerOnlyFn(() => Math.floor(Math.random() * 100))
const randomNumber = createRandomNumber()

export const personServerFn = createServerFn({ method: 'GET' })
  .handler(({ data: name }) => {
    return { name, randomNumber }
  })`,
    })
    expect(
      await callFromClient(served, 'module.personServerFn', 'Ada'),
    ).toEqual({ name: 'Ada', randomNumber: expect.any(Number) })
  })

  test('invocation of createClientOnlyFn result is not treated as a candidate', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createClientOnlyFn, createServerFn } from '@tanstack/react-start'

const getWindowWidth = createClientOnlyFn(() => window.innerWidth)
export function readWidth() {
  const width = getWindowWidth()
  return width
}

export const personServerFn = createServerFn({ method: 'GET' })
  .handler(({ data: name }) => {
    return { name }
  })`,
    })
    expect(
      await inPage(
        served,
        'return [module.readWidth() === window.innerWidth, typeof module.personServerFn.url]',
      ),
    ).toEqual([true, 'string'])
    expect(await serverFnUrls(served)).toHaveLength(1)
  })

  test.each([
    [
      're-exported createServerOnlyFn still resolves correctly',
      `import { createServerOnlyFn } from '@tanstack/start-client-core'
export const myFn = createServerOnlyFn(() => 'server-only-value')`,
      'server-only-value',
    ],
    // `const createSO = createServerOnlyFn` is an alias, not an invocation
    [
      'aliased factory is still detected as a candidate',
      `import { createServerOnlyFn } from '@tanstack/react-start'

const createSO = createServerOnlyFn
export const myFn = createSO(() => 'aliased-server-only')`,
      'aliased-server-only',
    ],
  ])('%s', async (_, code, body) => {
    const served = await serveCase(host, { 'module.tsx': code })
    expect(served.code.client).not.toContain(body)
    expect(await settledInPage(served, 'module.myFn')).toEqual(throwsError)
  })
})

describe('re-export chain resolution', () => {
  // `@third-party/lib` of `libraryPackages`

  test.each(libraryChainRows)(
    'resolves $fn via re-export chain on $env',
    async ({ env, fn, value, absent }) => {
      const served = await serveCase(host, {
        'module.tsx': `export { getThemeData, initClientFeature } from '@third-party/lib'\n`,
      })
      const exported =
        fn === 'createIsomorphicFn' ? 'getThemeData' : 'initClientFeature'
      if (absent) {
        const library = await host.host.transform(
          '/node_modules/@third-party/lib/index.js',
          env === 'client' ? 'client' : 'ssr',
        )
        expect(library).not.toContain(absent)
      }
      if (env === 'client') {
        expect(await settledInPage(served, `module.${exported}`)).toEqual(value)
      } else {
        const ssr = await served.ssr()
        expect(settle(ssr[exported] as () => unknown)).toEqual(value)
      }
    },
  )

  test('handles deeper re-export chains', async () => {
    const served = await serveCase(host, {
      'module.tsx': deeperChainModule,
    })
    expect(served.code.client).not.toContain('deep-server')
    expect(await inPage(served, 'return module.deepFn()')).toBe('deep-client')
  })

  /** `'settled'` once `work` settles, `'still compiling'` after 2 s. */
  async function settlesWithin(work: Promise<unknown>) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        work.then(
          () => 'settled',
          () => 'settled',
        ),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 2_000, 'still compiling')
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  test.each(reexportCycles)(
    'handles circular import chain: $name',
    async ({ files }) => {
      // the cycle never reaches a factory: serving settles instead of looping
      const startCase = await host.case({
        ...files,
        'module.tsx': cycleModule,
      })
      expect(await settlesWithin(startCase.served('module.tsx', 'ssr'))).toBe(
        'settled',
      )
    },
  )

  // a self-referencing initializer (saved mid-edit) settles instead of looping; edits: start-compiler-dev-edits.test.ts
  test('compiling a self-referencing binding settles', async () => {
    const startCase = await host.case({
      'module.tsx': `import { createServerFn } from '@tanstack/react-start'
export const fn: any = fn.handler(async () => 'x')
export const real = createServerFn().handler(async () => 'y')`,
    })
    expect(await settlesWithin(startCase.served())).toBe('settled')
  })
})

test('leaves unrelated SSR middleware chains as written when a server function factory is present', async () => {
  const served = await serveCase(
    host,
    {
      'auth-wrapper.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start';
const middleware = createMiddleware({ type: 'function' }).server(({ next }) => next({ context: { role: 'admin' } }));
export const factory = createServerFn().middleware([middleware]);`,
      'uses-factory.ts': `import { factory } from './auth-wrapper';
export const role = factory.handler(async ({ context }) => context.role);`,
    },
    { file: 'auth-wrapper.ts' },
  )
  expect(
    await callServerFnThroughCallers(served, 'module.role', undefined, {
      file: 'uses-factory.ts',
    }),
  ).toBe('admin')
})

test.each([
  `(createServerOnlyFn)(() => 'server-value')`,
  `(createIsomorphicFn)().server(() => 'server-value').client(() => 'client-value')`,
  `(createIsomorphicFn().server(() => 'server-value')).client(() => 'client-value')`,
])(
  'compiles transparent parentheses around native call chains: %s',
  async (expression) => {
    const served = await serveCase(
      host,
      {
        'parenthesized.ts': `import { createServerOnlyFn, createIsomorphicFn } from '@tanstack/react-start'; export const fn = ${expression}`,
      },
      { file: 'parenthesized.ts' },
    )
    const { fn } = await served.ssr('parenthesized.ts')
    expect(fn()).toBe('server-value')
  },
)

test('compiles a server function through a parenthesized namespace receiver', async () => {
  const served = await serveCase(
    host,
    {
      'namespace-parenthesized.ts': `import * as Start from '@tanstack/react-start'; export const fn = (Start).createServerFn().handler(() => 'private-server-body')`,
    },
    { file: 'namespace-parenthesized.ts' },
  )
  expect(served.code.client).not.toContain('private-server-body')
  expect(
    await serverFnUrls(served, 'module', {
      file: 'namespace-parenthesized.ts',
    }),
  ).toHaveLength(1)
  expect(
    await callFromClient(served, 'module.fn', undefined, {
      file: 'namespace-parenthesized.ts',
    }),
  ).toBe('private-server-body')
})

test('leaves a server fn of a parameter shadowing the namespace receiver alone', async () => {
  const served = await serveCase(host, {
    'module.tsx': `import * as Start from '@tanstack/react-start'
export function make(Start) {
  return (Start).createServerFn().handler(() => 'local-runtime-body')
}`,
  })
  expect(
    await inPage(
      served,
      `const local = { createServerFn: () => ({ handler: (fn) => fn }) }
return module.make(local)()`,
    ),
  ).toBe('local-runtime-body')
})

// the client keeps no server implementation; each export evaluates to the client runtime's value
test.each<{
  expression: string
  script: string
  expected: unknown
}>([
  {
    expression: `(Start).createServerOnlyFn(() => 'private-server-body')`,
    script: 'return settle(module.fn)',
    expected: throwsError,
  },
  {
    expression: `(Start).createIsomorphicFn().server(() => 'private-server-body').client(() => 'client-value')`,
    script: 'return { value: module.fn() }',
    expected: 'client-value',
  },
  {
    // a real middleware: `.client()` still runs, `.server()` is gone
    expression: `(Start).createMiddleware({ type: 'function' }).client(({ next }) => next({ sendContext: { from: 'client-value' } })).server(() => 'private-server-body')`,
    script: `return { value: [
  module.fn.options.type,
  module.fn.options.server === undefined,
  shapeOf(await module.fn.options.client({ next: (result) => result })),
] }`,
    expected: ['function', true, { sendContext: { from: 'client-value' } }],
  },
])(
  'removes server-only code through a parenthesized namespace: $expression',
  async ({ expression, script, expected }) => {
    const served = await serveCase(
      host,
      {
        'namespace-builtins.ts': `import * as Start from '@tanstack/react-start'; export const fn = ${expression}`,
      },
      { file: 'namespace-builtins.ts' },
    )
    expect(served.code.client).not.toContain('private-server-body')
    expect(
      fromPage(
        await inPage<PageSettled>(served, `${shapeOf}\n${script}`, {
          file: 'namespace-builtins.ts',
        }),
      ),
    ).toEqual(expected)
  },
)
