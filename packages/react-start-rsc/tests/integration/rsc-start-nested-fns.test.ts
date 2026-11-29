/**
 * With a separate provider, a server fn hoisted from an object's entry
 * (SPEC J4.6) is a server fn in every environment; one capturing a binding
 * of its enclosing function is a compile error at the capture.
 */
import { describe, expect, test } from 'vitest'
import {
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { errorsOf, waitForHydration } from './rsc-app'
import {
  openRscPage,
  startRscDevServer,
  startRscRsbuildDevServer,
} from './rsc-serial'

const hoistable = `import { createServerFn } from '@tanstack/react-start'
import { secret } from './secret'
const METHOD = 'POST'
export const fns = {
  make: createServerFn({ method: METHOD }).handler(async () => secret()),
}
`

const capturing = [
  {
    name: 'a parameter in the handler',
    code: `import { createServerFn } from '@tanstack/react-start'
import { secret } from './secret'
export function make(id: string) {
  const fn = createServerFn().handler(async () => secret(id))
  return fn
}
`,
    at: 'id))',
  },
  {
    name: 'a local const in the handler',
    code: `import { createServerFn } from '@tanstack/react-start'
import { secret } from './secret'
export function make() {
  const scope = 'a'
  const fn = createServerFn().handler(async () => secret(scope))
  return fn
}
`,
    at: 'scope))',
  },
  {
    name: 'a hook result in the handler',
    code: `import { createServerFn } from '@tanstack/react-start'
import { useState } from 'react'
import { secret } from './secret'
export function Comp() {
  const [count] = useState('a')
  const fn = createServerFn().handler(async () => secret(count))
  return fn
}
`,
    at: 'count))',
  },
]

const files = {
  'src/secret.ts': `export const secret = (x = 'MARK_NESTED') => x\n`,
  'src/fns.ts': hoistable,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { fns } from '../fns'
export const Route = createFileRoute('/')({
  loader: () => fns.make(),
  component: Page,
})
function Page() {
  return <p data-testid="label">loaded {Route.useLoaderData()}</p>
}
`,
}

/** 1-based line and column of `at` in `code`. */
function positionOf(code: string, at: string) {
  const offset = code.indexOf(at)
  expect(offset, `${at} in the source`).toBeGreaterThanOrEqual(0)
  const before = code.slice(0, offset)
  const line = before.split('\n').length
  return { line, column: offset - before.lastIndexOf('\n') }
}

describe('Vite dev with a separate RSC provider', () => {
  test('a hoisted server fn runs in every environment', async () => {
    const server = await startRscDevServer({ browser: true, files })
    const inProvider = await server.import('/src/fns.ts', 'rsc')
    expect(typeof inProvider.fns.make).toBe('function')
    const inSsr = await server.import('/src/fns.ts', 'ssr')
    expect(typeof inSsr.fns.make).toBe('function')
    const page = await openRscPage(server, '/')
    await page
      .locator('[data-testid=label]', { hasText: /loaded MARK_NESTED/ })
      .waitFor()
    await waitForHydration(page)
    expect(errorsOf(page)).toEqual([])
    const client = await server.transform('/src/fns.ts', 'client')
    expect(client).not.toContain('MARK_NESTED')
    expect(client).not.toContain('./secret')
  })

  test.for(capturing)(
    'a server fn nested in a function capturing $name is a compile error in every environment',
    async ({ code, at }) => {
      const server = await startRscDevServer({
        files: { ...files, 'src/fns.ts': code },
      })
      const position = positionOf(code, at)
      for (const environment of ['client', 'ssr', 'rsc']) {
        const mark = server.diagnostics.length
        const thrown = await server.transform('/src/fns.ts', environment).then(
          () => undefined,
          (error: unknown) => error,
        )
        expect(thrown, `${environment} serves the module`).toBeDefined()
        expectDiagnostic(
          [...diagnosticsOf(thrown), ...server.diagnostics.slice(mark)],
          {
            severity: 'error',
            file: 'src/fns.ts',
            root: server.root,
            position,
          },
        )
      }
    },
  )
})

describe('Rsbuild dev with an RSC layer', () => {
  test('a hoisted server fn runs, and a capture in a function is a compile error', async () => {
    const server = await startRscRsbuildDevServer({ browser: true, files })
    expect(server.errors).toEqual([])
    const page = await openRscPage(server, '/')
    await page
      .locator('[data-testid=label]', { hasText: /loaded MARK_NESTED/ })
      .waitFor()
    await waitForHydration(page)
    expect(errorsOf(page)).toEqual([])
    const client = Object.values(await server.outputs('client')).join('\n')
    expect(client).not.toContain('MARK_NESTED')

    for (const { code, at } of capturing) {
      const mark = server.diagnostics.length
      const thrown = await server.edit({ 'src/fns.ts': code }).then(
        () => undefined,
        (error: unknown) => error,
      )
      expectDiagnostic(
        [...diagnosticsOf(thrown), ...server.diagnostics.slice(mark)],
        {
          severity: 'error',
          file: 'src/fns.ts',
          root: server.root,
          position: positionOf(code, at),
        },
      )
    }
  })
})
