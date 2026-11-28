// A route file's pragmas mean in the split route what the project's own tools
// (JSX transform, refresh runtime) make them mean unsplit (SPEC J2.16, G10,
// G11, G12).
import ts from 'typescript'
import { describe, expect, test } from 'vitest'
import { BuildError } from '@tanstack/compiler-test-utils/build-harness'
import {
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { tanstackRouter } from '../../src/vite'
import { build, frameworks, routeApp, routeHead } from '../build-harness'
import { openRouteHmrPage } from '../serial'
import type { Framework } from '../build-harness'

const styledRoute = (header: string, afterImports = '') =>
  `${header}${routeHead()}${afterImports}
function Page() {
  return <div id="styled" css={{ color: 'red' }}>MARK_STYLED</div>
}
export const Route = createFileRoute('/')({ component: Page })
`

async function styledColour(
  route: string,
  autoCodeSplitting: boolean,
  options: Partial<Parameters<typeof build>[0]>,
) {
  const app = await build({
    bundler: 'rspack',
    env: 'client',
    pluginOptions: { autoCodeSplitting },
    ...options,
    files: routeApp(route, { env: 'client' }),
  })
  const run = await app.run(`await entry.mount(entry.Route.options.component)
return getComputedStyle(document.getElementById('styled')).color`)
  expect(run.html).toContain('MARK_STYLED')
  return { app, colour: run.result as string }
}

// The split route renders the colour the untouched one does (Emotion's `css`
// prop applied or not); left unsplit with a warning is fine too (J2.8).
async function expectSplitRendersLikeUntouched(
  route: string,
  untouchedStyled: boolean,
  options: Partial<Parameters<typeof build>[0]> = {},
) {
  const untouched = await styledColour(route, false, options)
  expect(
    untouched.colour === 'rgb(255, 0, 0)',
    `precondition: the project's JSX transform ${untouchedStyled ? 'reads' : 'ignores'} the pragma in the untouched file (colour ${untouched.colour})`,
  ).toBe(untouchedStyled)
  const split = await styledColour(route, true, options)
  if (split.app.where('MARK_STYLED') !== 'lazy') {
    expectDiagnostic([...split.app.warnings, ...split.app.consoleMessages], {
      severity: 'warning',
      file: 'routes/index.tsx',
      root: split.app.root,
    })
  }
  expect(split.colour).toBe(untouched.colour)
}

describe('a @jsxImportSource pragma written after the imports', () => {
  test('means in the split route what it means in the untouched route (Rspack: SWC reads it)', () =>
    expectSplitRendersLikeUntouched(
      styledRoute('', '/** @jsxImportSource @emotion/react */'),
      true,
    ))
})

// SWC reads JSX pragmas in block comments only, starting their line: the
// chunk carries the pragma in a block comment, the notice stays (G12).
describe('a license comment holding a JSX pragma, on Rspack', () => {
  test.each([
    {
      name: 'the pragma in effect',
      header: `/**\n * @license MIT\n * @jsxImportSource @emotion/react\n */\n`,
      styled: true,
    },
    {
      name: 'a pragma after the `!` of the comment on its line',
      header: `/*! @jsxImportSource @emotion/react */\n`,
      styled: false,
    },
    {
      name: 'a pragma after `@license` on its line',
      header: `/** @license MIT @jsxImportSource @emotion/react */\n`,
      styled: false,
    },
    {
      name: 'a pragma name with its value on the next line',
      header: `/**\n * @license MIT\n * @jsxImportSource\n * @emotion/react\n */\n`,
      styled: false,
    },
    {
      name: 'a pragma name with no value on its line',
      header: `/**\n * @license MIT\n * Note @jsx\n * Copyright\n */\n`,
      styled: false,
    },
  ])(
    '$name: the split route renders as the untouched route does',
    ({ header, styled }) =>
      expectSplitRendersLikeUntouched(styledRoute(header), styled),
  )
})

// TypeScript's JSX transform (a project's pre plugin) reads a pragma before
// the first statement only, and a directive is one: the split modules keep
// the source's order.
const typescriptJsx = {
  name: 'test:typescript-jsx',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/\.tsx$/.test(id.split('?')[0]!)) {
      return undefined
    }
    return {
      code: ts.transpileModule(code, {
        fileName: 'route.tsx',
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ESNext,
        },
      }).outputText,
      map: null,
    }
  },
}

describe('a pragma comment and a directive, on Vite with TypeScript JSX', () => {
  test.each([
    {
      name: 'the pragma before the directive',
      header: `/** @jsxImportSource @emotion/react */\n'use client'\n`,
      styled: true,
    },
    {
      name: 'the pragma after the directive',
      header: `'use client'\n/** @jsxImportSource @emotion/react */\n`,
      styled: false,
    },
  ])(
    '$name: the split route renders as the untouched route does',
    ({ header, styled }) =>
      expectSplitRendersLikeUntouched(styledRoute(header), styled, {
        bundler: 'vite',
        routerPlugins: (config) => [tanstackRouter(config), typescriptJsx],
      }),
  )
})

// An unsupported plugin order (G11): the build works, or fails naming both
// plugins; never a silent wrong result (#6760).
describe('a framework JSX plugin registered before the router plugin', () => {
  const route = (
    framework: Framework,
  ) => `${routeHead(framework)}function Page() {
  return <p>MARK_COMPONENT</p>
}
export const Route = createFileRoute('/')({ component: Page })
`
  const jsxPlugins: Record<
    Framework,
    { names: RegExp; create: () => Promise<unknown> }
  > = {
    react: {
      names: /@vitejs\/plugin-react|\bvite:react-[\w:-]+/,
      create: async () => (await import('@vitejs/plugin-react')).default(),
    },
    solid: {
      names: /vite-plugin-solid|\bsolid\(\)|['"`]solid['"`]/,
      create: async () =>
        (await import('vite-plugin-solid')).default({ ssr: true }),
    },
    vue: {
      names: /@vitejs\/plugin-vue-jsx|\bvueJsx\b|\bvite:vue-jsx\b/,
      create: async () => (await import('@vitejs/plugin-vue-jsx')).default(),
    },
  }
  const routerPluginNames =
    /@tanstack\/router-plugin|\btanstackRouter\b|\bTanStackRouterVite\b|\btanstack-router\b/

  const namesBoth = (text: string, jsx: RegExp) =>
    jsx.test(text) && routerPluginNames.test(text)

  const outcomes: Record<Framework, 'split' | 'refused'> = {
    react: 'refused',
    solid: 'refused',
    vue: 'split',
  }

  test.each(frameworks)(
    'a %s app splits the route and renders it, or fails the build naming both plugins',
    async (framework) => {
      const { names, create } = jsxPlugins[framework]
      const jsxPlugin = await create()
      let app
      try {
        app = await build({
          bundler: 'vite',
          env: 'ssr',
          framework,
          pluginOptions: { target: framework },
          routerPlugins: (config) => [jsxPlugin, tanstackRouter(config)],
          files: routeApp(route(framework), { env: 'ssr', framework }),
        })
      } catch (error) {
        if (!(error instanceof BuildError)) {
          throw error
        }
        expect(outcomes[framework]).toBe('refused')
        expect(
          diagnosticsOf(error, 'error').some(({ text }) =>
            namesBoth(text, names),
          ),
          String(error),
        ).toBe(true)
        return
      }
      expect(outcomes[framework]).toBe('split')
      const run = await app.run(
        'return await entry.render(entry.Route.options.component)',
      )
      expect(run.result).toContain('MARK_COMPONENT')
      expect(app.where('MARK_COMPONENT')).toBe('lazy')
    },
  )
})

// After the same click and edit, the split app shows what the unsplit app
// shows (G10 never requires a reload).
describe('refresh pragma comments of a route file, in a real page', () => {
  const solidCounter = (
    header: string,
    aboveComponent: string,
    version: string,
  ) => `${header}import { createFileRoute } from '@tanstack/solid-router'
import { createSignal } from 'solid-js'
${aboveComponent}function Page() {
  const [count, setCount] = createSignal(0)
  return (
    <button onClick={() => setCount(count() + 1)}>
      Counter ${version} count {count()}
    </button>
  )
}
export const Route = createFileRoute('/')({ component: Page })
`

  async function counterAfterEdit(
    autoCodeSplitting: boolean,
    header: string,
    aboveComponent: string,
  ) {
    const app = await openRouteHmrPage({
      target: 'solid',
      pluginOptions: { autoCodeSplitting },
      files: {
        'routes/index.tsx': solidCounter(header, aboveComponent, 'v1'),
      },
      ready: 'Counter v1 count 0',
    })
    await app.click('button')
    await app.page.waitForText('Counter v1 count 1')
    await app.edit(
      { 'routes/index.tsx': solidCounter(header, aboveComponent, 'v2') },
      /Counter v2 count \d/,
    )
    return /Counter v2 count \d/.exec(await app.page.text())?.[0]
  }

  test.each([
    {
      name: 'a // @refresh reload file header',
      header: '// @refresh reload\n',
      aboveComponent: '',
    },
    {
      name: 'a // @refresh reload comment above the split component',
      header: '',
      aboveComponent: '// @refresh reload\n',
    },
    {
      name: 'a // @refresh skip file header',
      header: '// @refresh skip\n',
      aboveComponent: '',
    },
  ])(
    'with $name, an edit of a Solid route shows what it shows unsplit',
    async ({ header, aboveComponent }) => {
      const [unsplit, split] = await Promise.all([
        counterAfterEdit(false, header, aboveComponent),
        counterAfterEdit(true, header, aboveComponent),
      ])
      expect(unsplit).toMatch(/Counter v2 count \d/)
      expect(split).toBe(unsplit)
    },
  )
})

// Vite's plugin-react gives `/* @refresh reset */` no observable effect: Rsbuild.
interface Comments {
  header?: string
  inBody?: string
  inJsx?: string
  aboveRoute?: string
  eof?: string
}

describe('a React /* @refresh reset */ comment, on Rsbuild', () => {
  const reactCounter = (
    {
      header = '',
      inBody = '',
      inJsx = '',
      aboveRoute = '',
      eof = '',
    }: Comments,
    version: string,
  ) => `${header}import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
function Page() {
${inBody}  const [count, setCount] = useState(0)
  return (
    <button onClick={() => setCount(count + 1)}>
      ${inJsx}Counter {'${version}'} count {count}
    </button>
  )
}
${aboveRoute}export const Route = createFileRoute('/')({ component: Page })${eof}
`
  async function counterAfterEdit(
    autoCodeSplitting: boolean,
    comments: Comments,
  ) {
    const app = await openRouteHmrPage({
      bundler: 'rsbuild',
      pluginOptions: { autoCodeSplitting },
      files: { 'routes/index.tsx': reactCounter(comments, 'v1') },
      ready: 'Counter v1 count 0',
    })
    await app.click('button')
    await app.page.waitForText('Counter v1 count 1')
    await app.edit(
      { 'routes/index.tsx': reactCounter(comments, 'v2') },
      /Counter v2 count \d/,
    )
    return /Counter v2 count \d/.exec(await app.page.text())?.[0]
  }

  test.each([
    { name: 'a file header', header: '/* @refresh reset */\n', count: 0 },
    {
      name: 'a JSDoc file header',
      header: '/** @refresh reset */\n',
      count: 0,
    },
    {
      name: 'above the Route export',
      aboveRoute: '/* @refresh reset */\n',
      count: 0,
    },
    // (one space only)
    {
      name: 'a header with two spaces',
      header: '/* @refresh  reset */\n',
      count: 1,
    },
    {
      name: 'a header with a tab',
      header: '/* @refresh\treset */\n',
      count: 1,
    },
    {
      name: 'a header with a line break',
      header: '/* @refresh\nreset */\n',
      count: 1,
    },
    // (SWC reads a comment leading its line or at the end, outside types)
    {
      name: 'a line of the component body',
      inBody: '  /* @refresh reset */\n',
      count: 0,
    },
    { name: 'the end of the file', eof: ' /* @refresh reset */', count: 0 },
    {
      name: 'JSX children after a token',
      inJsx: '{/* @refresh reset */}',
      count: 1,
    },
    {
      name: 'a type member',
      aboveRoute: 'type T = { /* @refresh reset */ m: number }\n',
      count: 1,
    },
  ])(
    'with the comment as $name, an edit of the split route shows what it shows unsplit',
    async ({ count, ...comments }) => {
      const [unsplit, split] = await Promise.all([
        counterAfterEdit(false, comments),
        counterAfterEdit(true, comments),
      ])
      expect(unsplit).toBe(`Counter v2 count ${count}`)
      expect(split).toBe(unsplit)
    },
  )
})
