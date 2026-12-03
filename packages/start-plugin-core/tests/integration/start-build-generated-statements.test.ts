/**
 * Statements next to the declarations Start generates keep their meaning.
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { routeFiles } from './start-build-route-app'

describe.each(startBundlers)('%s build', (bundler) => {
  test.each([
    {
      shape: 'a license comment between it and the generated declaration',
      statements: `const mw = createMiddleware().server(({ next }) => next());
(globalThis).marker = 'MARK_STATEMENT';
/*! license */`,
    },
    {
      shape: 'an isomorphic call the server rewrites',
      statements: `const mw = createMiddleware().server(({ next }) => next());
createIsomorphicFn().server(() => { globalThis.marker = 'MARK_STATEMENT' })();`,
    },
    {
      shape: 'an isomorphic call after an import that goes',
      statements: `globalThis.before = 1 // a comment;
import { createFileRoute } from '@tanstack/react-router';
createIsomorphicFn().server(() => { globalThis.marker = 'MARK_STATEMENT' })();
const mw = createMiddleware().server(({ next }) => next());`,
    },
  ])(
    'a statement starting with a parenthesis stays a statement after $shape',
    async ({ statements }) => {
      const { client, ssr } = await buildStart({
        bundler,
        files: {
          ...routeFiles,
          'src/routes/index.tsx': `${statements.includes('@tanstack/react-router') ? '' : `import { createFileRoute } from '@tanstack/react-router'\n`}import {
  createIsomorphicFn,
  createMiddleware,
  createServerFn,
} from '@tanstack/react-start'
${statements}
(globalThis as any).greet = createServerFn()
  .middleware([mw])
  .handler(async () => globalThis.marker)
export const load = () => (globalThis as any).greet
export const Route = createFileRoute('/')({
  component: () => 'MARK_COMPONENT',
})
`,
          'src/client-entry.ts': `export { getRouter } from './router'
export { load } from './routes/index'
`,
          'src/ssr-entry.ts': `export { getRouter } from './router'
export { load } from './routes/index'
${callByIdExports}`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      })
      const id = (await client.run(`return entry.load().url`)).result
      expect(
        (
          await ssr.run(
            `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(id)}))`,
          )
        ).result,
      ).toBe('MARK_STATEMENT')
    },
  )

  test.each([
    { shape: 'its annotation', annotation: '/* @__PURE__ */' },
    {
      shape: 'a comment after its annotation',
      annotation: '/*#__PURE__*/ /* note */',
    },
  ])(
    'a pure-annotated client-only fn whose argument the client keeps still runs it, with $shape',
    async ({ annotation }) => {
      const { client } = await buildStart({
        bundler,
        files: {
          ...routeFiles,
          'src/fns.ts': `import { createClientOnlyFn } from '@tanstack/react-start'
function register() {
  ;(globalThis as any).registered = 'MARK_REGISTERED'
  return () => 1
}
const f = ${annotation} createClientOnlyFn(register())
`,
          'src/client-entry.ts': `export { getRouter } from './router'
import './fns'
export const registered = () => (globalThis as any).registered
`,
          'src/ssr-entry.ts': `export { getRouter } from './router'\n`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      })
      expect((await client.run(`return entry.registered()`)).result).toBe(
        'MARK_REGISTERED',
      )
    },
  )

  test('a pure-annotated call of the function an isomorphic fn gives stays pure: unused, it goes', async () => {
    const { client } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/fns.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
const unused = /* @__PURE__ */ createIsomorphicFn()
  .server(() => 1)
  .client(() => {
    ;(globalThis as any).called = 'MARK_CALLED'
  })()
export const used = 'MARK_USED'
`,
        'src/client-entry.ts': `export { getRouter } from './router'
export { used } from './fns'
export const called = () => (globalThis as any).called ?? null
`,
        'src/ssr-entry.ts': `export { getRouter } from './router'\n`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect(
      (await client.run(`return [entry.used, entry.called()]`)).result,
    ).toEqual(['MARK_USED', null])
  })

  test.each([
    {
      shape: 'at the top level',
      fns: `export const a = 1
/* @__PURE__ */createIsomorphicFn().server(() => 2).client(() => 2)()
export const read = () => a
`,
    },
    {
      shape: 'in a function',
      fns: `export function read() {
  const a = 1
  /*#__PURE__*/createIsomorphicFn().server(() => 2).client(() => 2)()
  return a
}
`,
    },
    {
      shape: 'whose member it reads',
      fns: `export const a = 1
/* @__PURE__ */createIsomorphicFn().server(() => 2).client(() => 2).name
export const read = () => a
`,
    },
  ])(
    'a statement starting with a pure-annotated isomorphic fn stays a statement after a line without a semicolon, $shape',
    async ({ fns }) => {
      const entry = `export { getRouter } from './router'
export { read } from './fns'
`
      const { client, ssr } = await buildStart({
        bundler,
        files: {
          ...routeFiles,
          'src/fns.ts': `import { createIsomorphicFn } from '@tanstack/react-start'\n${fns}`,
          'src/client-entry.ts': entry,
          'src/ssr-entry.ts': entry,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      })
      expect((await client.run(`return entry.read()`)).result).toBe(1)
      expect((await ssr.run(`return entry.read()`)).result).toBe(1)
    },
  )

  test('a module whose only import the client erases stays a module', async () => {
    const { client } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/fns.ts': `import { createServerOnlyFn } from '@tanstack/react-start'
const ready = await Promise.resolve('MARK_MODULE')
;(globalThis as any).fns = { ready, only: createServerOnlyFn(() => 1) }
export {}
`,
        'src/client-entry.ts': `export { getRouter } from './router'
import './fns'
export const ready = () => (globalThis as any).fns.ready
`,
        'src/ssr-entry.ts': `export { getRouter } from './router'\n`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect((await client.run(`return entry.ready()`)).result).toBe(
      'MARK_MODULE',
    )
  })

  test('a hoisted server fn reads a const a type of its name precedes', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
export type Check = (data: string) => string
export const Check: Check = (data) => data
export const fns = {
  load: createServerFn()
    .validator(Check)
    .handler(async () => 'MARK_FN'),
}
export const Route = createFileRoute('/')({
  component: () => 'MARK_COMPONENT',
})
`,
        'src/client-entry.ts': `export { getRouter } from './router'
export { fns } from './routes/index'
`,
        'src/ssr-entry.ts': `export { getRouter } from './router'
export { fns } from './routes/index'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    const id = (await client.run(`return entry.fns.load.url`)).result
    expect(
      (
        await ssr.run(
          `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(id)}), 'x')`,
        )
      ).result,
    ).toBe('MARK_FN')
  })

  test('a route file whose first statement starts with a parenthesis stays a statement of its own', async () => {
    const { ssr } = await buildStart({
      bundler,
      files: {
        ...routeFiles,
        'src/routes/index.tsx': `;(globalThis).parenStatement = 'MARK_PAREN'
export const greet = createServerFn().handler(async () => 'MARK_FN')
import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
export const Route = createFileRoute('/')({ component: () => 'MARK_COMPONENT' })
`.slice(1),
        'src/client-entry.ts': `export { getRouter } from './router'\n`,
        'src/ssr-entry.ts': `export { getRouter } from './router'
export { greet } from './routes/index'
`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect((await ssr.run(`return globalThis.parenStatement`)).result).toBe(
      'MARK_PAREN',
    )
  })
})
