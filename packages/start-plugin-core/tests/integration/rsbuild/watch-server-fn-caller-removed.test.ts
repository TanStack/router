/**
 * Rsbuild `build --watch` with RSC: a server function whose only caller (a
 * server fn or a client call) an edit removed is in no server output, as in
 * a cold build of the edited source (rule 2 of the Rsbuild host).
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rsbuildRscLinks } from '../../start-plugins'
import { rscAppFiles } from '../rsc-warning-app'

const files = {
  ...rscAppFiles,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { fn1 } from '../fn0'
export const Route = createFileRoute('/')({
  loader: async () => ({ value: await fn1() }),
  component: Home,
})
function Home() {
  return <main>{Route.useLoaderData().value}</main>
}
`,
  'src/fn0.ts': `import { createServerFn } from '@tanstack/react-start'
import { fn1 as next } from './fn1'
export const fn1 = createServerFn().handler(() => next())
`,
  'src/fn1.ts': `import { createServerFn } from '@tanstack/react-start'
export const fn1 = createServerFn().handler(() => 'MARK_DEEP_VALUE')
`,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
}
const withoutCall = `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => <main>MARK_NO_CALL</main>,
})
`
const plainFn0 = `export const fn1 = () => 'MARK_REMOVED_FN_1'\n`
const options = {
  bundler: 'rsbuild' as const,
  entry: 'src/entry.ts',
  symlinks: rsbuildRscLinks(),
  start: { rsc: { enabled: true } } as never,
}

describe('rsbuild build --watch with RSC: a server function whose only caller an edit removed', () => {
  test('the rebuild has the function in no server output, as a cold build of the edited source', async () => {
    const cold = await buildStart({
      ...options,
      files: { ...files, 'src/fn0.ts': plainFn0 },
    })
    const coldDeep = cold.ssr.locate('MARK_DEEP_VALUE')
    expect([...coldDeep.eager, ...coldDeep.lazy]).toEqual([])

    const watched = await buildStart({
      ...options,
      files,
      watchEdits: [{ edits: { 'src/fn0.ts': plainFn0 } }],
    })
    const removed = watched.ssr.locate('MARK_REMOVED_FN_1')
    expect([...removed.eager, ...removed.lazy].length).toBeGreaterThan(0)
    const deep = watched.ssr.locate('MARK_DEEP_VALUE')
    expect([...deep.eager, ...deep.lazy]).toEqual([])
  })

  test('the last client call of a server function removed: the rebuild has it in no server output', async () => {
    const withCall = `import { createFileRoute } from '@tanstack/react-router'
import { fn1 } from '../fn1'
export const Route = createFileRoute('/')({
  loader: async () => ({ value: await fn1() }),
  component: Home,
})
function Home() {
  return <main>{Route.useLoaderData().value}</main>
}
`
    const watched = await buildStart({
      ...options,
      files: { ...files, 'src/routes/index.tsx': withCall },
      watchEdits: [{ edits: { 'src/routes/index.tsx': withoutCall } }],
    })
    const page = watched.ssr.locate('MARK_NO_CALL')
    expect([...page.eager, ...page.lazy].length).toBeGreaterThan(0)
    const deep = watched.ssr.locate('MARK_DEEP_VALUE')
    expect([...deep.eager, ...deep.lazy]).toEqual([])
  })

  test('the last client call of two server functions whose handlers call each other removed: the rebuild has them in no server output', async () => {
    const watched = await buildStart({
      ...options,
      files: {
        ...files,
        'src/fn1.ts': `import { createServerFn } from '@tanstack/react-start'
import { fn1 as back } from './fn0'
export const fn1 = createServerFn().handler(() =>
  Math.random() > 2 ? back() : 'MARK_DEEP_VALUE',
)
`,
      },
      watchEdits: [{ edits: { 'src/routes/index.tsx': withoutCall } }],
    })
    const page = watched.ssr.locate('MARK_NO_CALL')
    expect([...page.eager, ...page.lazy].length).toBeGreaterThan(0)
    const deep = watched.ssr.locate('MARK_DEEP_VALUE')
    expect([...deep.eager, ...deep.lazy]).toEqual([])
  })
})
