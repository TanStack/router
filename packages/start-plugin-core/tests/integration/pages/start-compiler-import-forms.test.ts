// Every Start construct is recognised however its factory is imported
// (renamed, a namespace member, re-exported) or wrapped (`as`, `satisfies`),
// in each framework: the client keeps no server code, and each environment
// follows the construct's runtime contract.
import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { closeAfterAll } from '../../file-end'
import {
  callFromClient,
  callOnServer,
  createStartHost,
  fromPage,
  inPage,
  serveCase,
  settle,
  throwsError,
} from '../../regression-helpers'
import {
  forms,
  moduleFiles,
  moduleImports,
  nestedUnderWrappers,
  serverFnConstruct,
} from '../../compiler-inputs'
import { clientMiddleware, clientMiddlewareOf } from '../../page-values'
import type { Form } from '../../compiler-inputs'
import type {
  Framework,
  PageSettled,
  ServedCase,
  StartCase,
  StartHost,
} from '../../regression-helpers'

const frameworks: Array<Framework> = ['react', 'solid', 'vue']

// The hosts run without import protection and with `verbatimModuleSyntax`,
// so a leaked import shows in the loads.

async function settleInPage(served: StartCase, fn: string) {
  return fromPage(await inPage<PageSettled>(served, `return settle(${fn})`))
}

interface Construct {
  name: string
  /** The export `fn` (or `mw`), created by calling `callee`. */
  code: (callee: string, wrap: Form['wrap']) => string
  check: (served: ServedCase) => Promise<void>
}

const constructs: Array<Construct> = [
  {
    name: 'createServerFn',
    code: serverFnConstruct,
    check: async (served) => {
      expectNotLoaded(await served.loads(), ['./db.server'])
      // The client's fn is Start's fetcher (`url`) and keeps the options.
      expect(
        await inPage(
          served,
          `return { url: typeof module.fn.url, method: module.fn.method }`,
        ),
      ).toEqual({ url: 'string', method: 'POST' })
      expect((await served.ssr()).fn.method, 'ssr').toBe('POST')
      expect(await callOnServer(served, 'module.fn')).toBe('x')
      expect(await callFromClient(served, 'module.fn')).toBe('x')
    },
  },
  {
    name: 'createMiddleware',
    code: (callee, wrap) =>
      `export const mw = ${wrap(`${callee}({ type: 'function' }).server(async ({ next }) => {
  db.x()
  return next()
})`)}`,
    check: async (served) => {
      expectNotLoaded(await served.loads(), ['./db.server'])
      // The client drops `.server()`; the server keeps it.
      expect(
        await inPage(served, `return ${clientMiddlewareOf('module.mw')}`),
      ).toEqual(clientMiddleware('function'))
      expect((await served.ssr()).mw.options.server).toBeTypeOf('function')
    },
  },
  {
    name: 'createIsomorphicFn',
    code: (callee, wrap) =>
      `export const fn = ${wrap(`${callee}().server(() => db.x()).client(() => chart())`)}`,
    check: async (served) => {
      expectNotLoaded(await served.loads(), ['./db.server'])
      expectNotLoaded(await served.serverLoads(), ['./chart.client'])
      expect(await inPage(served, 'return module.fn()')).toBe('chart')
      expect((await served.ssr()).fn()).toBe('x')
    },
  },
  {
    name: 'createServerOnlyFn',
    code: (callee, wrap) =>
      `export const fn = ${wrap(`${callee}(() => db.x())`)}`,
    check: async (served) => {
      expectNotLoaded(await served.loads(), ['./db.server'])
      expect(await settleInPage(served, 'module.fn')).toEqual(throwsError)
      expect((await served.ssr()).fn()).toBe('x')
    },
  },
  {
    name: 'createClientOnlyFn',
    code: (callee, wrap) =>
      `export const fn = ${wrap(`${callee}(() => chart())`)}`,
    check: async (served) => {
      expectNotLoaded(await served.serverLoads(), ['./chart.client'])
      expect(await inPage(served, 'return module.fn()')).toBe('chart')
      const ssr = await served.ssr()
      expect(settle(ssr.fn)).toEqual(throwsError)
    },
  },
]

/** Renders `Page` with each framework's renderers: `html()` on the server, `mount()` in the page. */
const renderFiles: Record<Framework, Record<string, string>> = {
  react: {
    'render.server.tsx': `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { Page } from './module'
export const html = () => renderToString(createElement(Page))
`,
    'render.client.tsx': `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Page } from './module'
export function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  createRoot(container).render(createElement(Page))
  return container
}
`,
  },
  vue: {
    'render.server.tsx': `import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { Page } from './module'
export const html = () => renderToString(createSSRApp({ render: () => h(Page) }))
`,
    'render.client.tsx': `import { createApp, h } from 'vue'
import { Page } from './module'
export function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  createApp({ render: () => h(Page) }).mount(container)
  return container
}
`,
  },
  solid: {
    'render.server.tsx': `import { renderToString } from 'solid-js/web'
import { Page } from './module'
export const html = () => renderToString(() => <Page />)
`,
    'render.client.tsx': `import { render } from 'solid-js/web'
import { Page } from './module'
export function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  render(() => <Page />, container)
  return container
}
`,
  },
}

describe.each(frameworks)('%s', (framework) => {
  const pkg = `@tanstack/${framework}-start`
  let host: StartHost
  const opening = closeAfterAll()
  beforeAll(async () => {
    host = await opening(() => createStartHost({ framework }))
    await host.page()
  })

  describe.each(constructs)('$name', (construct) => {
    // How the factory is written is read the same for every framework: the
    // other frameworks keep one form, for their package's name.
    test.each(
      Object.keys(forms).filter(
        (formName) => framework === 'react' || formName === 'a renamed import',
      ),
    )('through %s', async (formName) => {
      const form = forms[formName]!
      const code = `${form.imports(pkg, construct.name)}
${moduleImports}
${construct.code(form.callee(construct.name), form.wrap)}`
      const served = await serveCase(host, {
        'module.tsx': code,
        ...moduleFiles,
      })
      await construct.check(served)
    })
  })

  test('a factory call under a TypeScript wrapper as another factory’s implementation', async () => {
    const served = await serveCase(host, {
      'module.tsx': nestedUnderWrappers(pkg),
    })
    const ssr = await served.ssr()
    expect([
      ssr.asserted(),
      ssr.satisfying(),
      ssr.nonNull(),
      await ssr.generic(),
    ]).toEqual([7, 7, 7, 7])
    expect(settle(ssr.clientOnly)).toEqual(throwsError)
    expect(await settleInPage(served, 'module.clientOnly')).toEqual(throwsError)
    expect(await settleInPage(served, 'module.asserted')).toEqual(throwsError)
  })

  // SPEC J4.5, §2.1
  describe('a renamed env-only factory read through a namespace import of a project module', () => {
    const files = {
      'factory.ts': `export { createServerOnlyFn as serverOnly, createClientOnlyFn as clientOnly } from '${pkg}'\n`,
      'db.server.ts': `export const db = { x: () => 'server-only-value' }\n`,
      'chart.client.ts': `export const chart = () => 'client-only-value'\n`,
    }

    const calls = [
      {
        name: 'createServerOnlyFn',
        code: `import * as factory from './factory'
import { db } from './db.server'
export const impl = factory.serverOnly(() => db.x())`,
        check: async (served: StartCase) => {
          expectNotLoaded(await served.loads(), ['./db.server'])
          expect(await settleInPage(served, 'module.impl')).toEqual(throwsError)
          expect((await served.ssr()).impl()).toBe('server-only-value')
        },
      },
      {
        name: 'createClientOnlyFn',
        code: `import * as factory from './factory'
import { chart } from './chart.client'
export const impl = factory.clientOnly(() => chart())`,
        check: async (served: StartCase) => {
          expectNotLoaded(await served.serverLoads(), ['./chart.client'])
          const ssr = await served.ssr()
          expect(settle(ssr.impl)).toEqual(throwsError)
          expect(await inPage(served, 'return module.impl()')).toBe(
            'client-only-value',
          )
        },
      },
    ]

    test.each(calls)(
      '$name next to a server fn: the other environment neither loads nor runs the implementation',
      async ({ code, check }) => {
        await check(
          await serveCase(host, {
            'module.tsx': `import { createServerFn } from '${pkg}'
${code}
export const fn = createServerFn().handler(async () => 'fn')`,
            ...files,
          }),
        )
      },
    )

    test.each(calls)(
      '$name alone in its module: the other environment neither loads nor runs the implementation',
      async ({ code, check }) => {
        await check(await serveCase(host, { 'module.tsx': code, ...files }))
      },
    )
  })

  // SPEC J4.11: the server renders the fallback without loading the children's modules.
  describe('<ClientOnly>', () => {
    const router = `@tanstack/${framework}-router`
    const chartFile = {
      'chart.client.tsx': `export const Chart = () => '<chart>'\n`,
    }

    /** A `<ClientOnly>` boundary written as `tag`, imported by `imports`. */
    async function checkBoundary(imports: string, tag: string) {
      const code = `${imports}
import { Chart } from './chart.client'
export const Page = () => (
  <div>
    <${tag} fallback={<p>loading</p>}>
      <Chart />
    </${tag}>
  </div>
)`
      const served = await serveCase(host, {
        'module.tsx': code,
        ...chartFile,
        ...renderFiles[framework],
      })
      expectNotLoaded(await served.serverLoads(), ['./chart.client'])
      expect(await served.loads()).toContain('./chart.client')
      const { html } = await served.ssr('render.server.tsx')
      const ssrHtml = (await html()) as string
      expect(ssrHtml).toContain('loading')
      expect(ssrHtml).not.toContain('chart')
      expect(
        await inPage(
          served,
          `const container = module.mount()
for (let i = 0; i < 200 && !container.textContent.includes('<chart>'); i++) {
  await new Promise((resolve) => setTimeout(resolve, 10))
}
const text = container.textContent
container.remove()
return text`,
          { file: 'render.client.tsx' },
        ),
      ).toContain('<chart>')
    }

    test.each([
      `import { ClientOnly as CO } from '${router}'`,
      `import { Link, ClientOnly as CO } from '${router}'`,
      `import{ClientOnly as CO}from '${router}'`,
    ])('through a renamed import: %s', async (imports) => {
      await checkBoundary(imports, 'CO')
    })

    test('through a namespace member', async () => {
      await checkBoundary(
        `import * as Router from '${router}'`,
        'Router.ClientOnly',
      )
    })
  })
})
