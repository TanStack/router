/**
 * SPEC J2.16: the compiler runs before the bundler's JSX transform, so it must keep a file-level JSX pragma when it
 * removes the import it sits on, and insert nothing above a pragma that must lead. `pragma-jsx` marks every element
 * it creates (`data-pragma`), so the effective runtime is visible.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from './file-end'
import {
  callOnServer,
  createStartHost,
  inPage,
  serveCase,
} from './regression-helpers'
import { untilInDom } from './page-values'
import type { StartCase, StartHost } from './regression-helpers'

const runtime = (
  react: string,
  factory: string,
) => `import * as React from '${react}'
export const Fragment = React.Fragment
export function ${factory}(type, props, ...rest) {
  return React.${factory}(type, { ...props, 'data-pragma': 'pragma-jsx' }, ...rest)
}
${
  factory === 'jsx'
    ? `export function jsxs(type, props, ...rest) {
  return React.jsxs(type, { ...props, 'data-pragma': 'pragma-jsx' }, ...rest)
}\n`
    : ''
}`

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() =>
    createStartHost({
      files: {
        'node_modules/pragma-jsx/package.json': JSON.stringify({
          name: 'pragma-jsx',
          type: 'module',
          exports: {
            './jsx-runtime': './jsx-runtime.js',
            './jsx-dev-runtime': './jsx-dev-runtime.js',
          },
        }),
        'node_modules/pragma-jsx/jsx-runtime.js': runtime(
          'react/jsx-runtime',
          'jsx',
        ),
        'node_modules/pragma-jsx/jsx-dev-runtime.js': runtime(
          'react/jsx-dev-runtime',
          'jsxDEV',
        ),
      },
      config: { optimizeDeps: { exclude: ['pragma-jsx'] } },
    }),
  )
}, 60_000)
beforeAll(async () => {
  await host.page()
}, 60_000)

async function clientPragma(served: StartCase, component: string) {
  return inPage(
    served,
    `return module.${component}({})?.props?.['data-pragma'] ?? null`,
  )
}

async function serverPragma(served: StartCase, component: string) {
  return (await served.ssr())[component]({})?.props?.['data-pragma'] ?? null
}

// each comment form on the import of a removed factory
test.each([
  {
    name: 'a block comment',
    output: 'client',
    component: 'Card',
    code: `/** @jsxImportSource pragma-jsx */
import { createIsomorphicFn } from '@tanstack/react-start'
const where = createIsomorphicFn()
  .server(() => 'server')
  .client(() => 'client')
export function Card() {
  return <div css={{ color: 'hotpink' }}>{where()}</div>
}`,
  },
  {
    name: 'a line comment',
    output: 'ssr',
    component: 'Button',
    code: `// @jsxImportSource pragma-jsx
import { createClientOnlyFn } from '@tanstack/react-start'
const track = createClientOnlyFn(() => window.alert('tracked'))
export function Button() {
  return <button css={{ color: 'hotpink' }} onClick={() => track()} />
}`,
  },
  {
    name: 'a file header comment',
    output: 'client',
    component: 'Panel',
    code: `/**
 * Copyright Example Corp.
 * @jsxImportSource pragma-jsx
 */
import { createServerOnlyFn } from '@tanstack/react-start'
const readSecret = createServerOnlyFn(() => process.env.SECRET)
export function Panel() {
  return <p css={{ color: 'hotpink' }} onClick={() => readSecret()} />
}`,
  },
] as const)(
  '$output: a @jsxImportSource pragma in $name survives the removal of the import it sits on',
  async ({ output, component, code }) => {
    const served = await serveCase(host, { 'module.tsx': code })
    expect(
      output === 'client'
        ? await clientPragma(served, component)
        : await serverPragma(served, component),
    ).toBe('pragma-jsx')
  },
)

test('client: classic @jsx and @jsxFrag pragmas survive the removal of the import they sit on', async () => {
  const served = await serveCase(host, {
    'module.tsx': `/** @jsxRuntime classic */
// @jsx h
// @jsxFrag Fragment
import { createIsomorphicFn } from '@tanstack/react-start'
import { h, Fragment } from './h'
const where = createIsomorphicFn()
  .server(() => 'server')
  .client(() => 'client')
export function List() {
  return <>{where()}</>
}`,
    // A classic JSX factory (as Preact's `h`): what it was called with.
    'h.ts': `export const Fragment = 'Fragment'
export function h(type: unknown, props: unknown, ...children: Array<unknown>) {
  return { factory: 'h', type, children }
}
`,
  })
  expect(await inPage(served, 'return module.List()')).toEqual({
    factory: 'h',
    type: 'Fragment',
    children: ['client'],
  })
})

// Oxc reads pragmas only from leading comments: inserted imports stay below them
describe('inserted server function imports stay below the @jsxImportSource pragma', () => {
  const code = `/** @jsxImportSource pragma-jsx */
import { createServerFn } from '@tanstack/react-start'
export const getGreeting = createServerFn().handler(async () => (
  <b css={{ color: 'hotpink' }}>hi</b>
))
export function Card() {
  return <div css={{ color: 'hotpink' }}>card</div>
}`
  // `handler`: the element the server fn returns, called from server code
  test.each(['client', 'ssr', 'handler'] as const)('%s', async (where) => {
    const served = await serveCase(host, { 'module.tsx': code })
    const pragma =
      where === 'client'
        ? await clientPragma(served, 'Card')
        : where === 'ssr'
          ? await serverPragma(served, 'Card')
          : ((
              (await callOnServer(served, 'module.getGreeting')) as {
                props?: Record<string, unknown>
              }
            ).props?.['data-pragma'] ?? null)
    expect(pragma).toBe('pragma-jsx')
  })
})

test.each([
  [
    // SPEC J2.16: stays ineffective (Oxc reads leading comments only)
    'a @jsxImportSource below a removed import stays as ineffective as in the untouched file',
    `import { createClientOnlyFn } from '@tanstack/react-start'
/** @jsxImportSource pragma-jsx */
export const Card = createClientOnlyFn(() => <div css={{ color: 'hotpink' }} />)`,
    null,
  ],
  [
    'a pragma after a directive stays ahead of inserted server function imports',
    `'use client'
/** @jsxImportSource pragma-jsx */
import { createServerFn } from '@tanstack/react-start'
export const getGreeting = createServerFn().handler(async () => 'hi')
export function Card() {
  return <div css={{ color: 'hotpink' }}>card</div>
}`,
    'pragma-jsx',
  ],
])('client: %s', async (_, code, pragma) => {
  const served = await serveCase(host, { 'module.tsx': code })
  expect(await clientPragma(served, 'Card')).toBe(pragma)
})

test('client: a Hydrate chunk keeps the file-level @jsxImportSource pragma', async () => {
  const served = await serveCase(host, {
    'module.tsx': `/** @jsxImportSource pragma-jsx */
import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
export function Card() {
  return (
    <Hydrate when={load()}>
      <div css={{ color: 'hotpink' }}>card</div>
    </Hydrate>
  )
}`,
    // mounts `Card` and gives the marker once the `<Hydrate>` children render
    'mount.tsx': `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Card } from './module'
${untilInDom}
export async function mount(text: string) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  root.render(createElement(Card))
  try {
    const shown = await untilInDom(container, () =>
      [...container.querySelectorAll('*')].find(
        (element) => element.textContent === text && element.children.length === 0,
      ),
    )
    return shown.getAttribute('data-pragma')
  } finally {
    root.unmount()
    container.remove()
  }
}
`,
  })
  expect(
    await inPage(served, `return module.mount('card')`, { file: 'mount.tsx' }),
  ).toBe('pragma-jsx')
})

// Hydrate loaders go below the pragma; the effective runtime counts (SPEC J2.16), not the comment text
test.each([
  {
    name: 'moves into a Hydrate chunk',
    imports: `import { Widget } from './widget'
import { Hydrate } from '@tanstack/react-start'`,
  },
  {
    name: 'stays in the parent',
    imports: `import { Hydrate } from '@tanstack/react-start'
import { Widget } from './widget'`,
  },
])(
  'client: the parent keeps selecting the pragma JSX runtime when the import it sits on $name',
  async ({ imports }) => {
    const served = await serveCase(host, {
      'module.tsx': `/** @jsxImportSource pragma-jsx */
${imports}
import { load } from '@tanstack/react-start/hydration'
export function Card() {
  return (
    <div css={{ color: 'hotpink' }}>
      <Hydrate when={load()}>
        <Widget />
      </Hydrate>
    </div>
  )
}`,
      'widget.tsx': `export const Widget = () => <span>widget</span>\n`,
    })
    expect(await clientPragma(served, 'Card')).toBe('pragma-jsx')
  },
)
