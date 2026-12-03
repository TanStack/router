/**
 * A build reports each violation where the problem is (by severity, file and
 * position), and the fix its report suggests builds without the denied code.
 */
import { describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  expectViolationsAt,
  rejection,
} from '../../importProtection/start-apps'
import { solidAppConfig } from '../hydrate-pages'
import type { StartBuildError } from '../../build-harness'

const db = `export const db = () => 'MARK_DB'\n`
/** The importer a report of a denied file reached by an unread import names. */
const importedBy = 'Imported by: src/entry.ts,'
const util = { 'src/lib/util.ts': `export const util = () => 'util'\n` }

/**
 * A denied file no import of which is read (a pattern import, a require())
 * is its own violation (SPEC J6.6): the report names the file and `at`.
 */
function expectFileReported(
  error: StartBuildError,
  denied: string,
  at: string,
) {
  expectViolationsAt(error, [{ environment: 'client', use: denied }])
  expect(error.diagnostics.map(({ text }) => text).join('\n')).toContain(at)
}

const widget = `export function Widget() {
  return <span data-mark="MARK_WIDGET">{window.location.host}</span>
}
`

describe.each(startBundlers)('%s build', (bundler) => {
  test('every surviving violation fails the build and is printed, not only the first', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/lib/db.server.ts': db,
          'src/lib/other.server.ts': `export const other = () => 'MARK_OTHER'\n`,
          'src/a.ts': `import { db } from './lib/db.server'\nexport const a = () => db()\n`,
          'src/entry.ts': `import { a } from './a'
import { other } from './lib/other.server'
export const read = () => [a(), other()]
`,
        },
        entry: 'src/entry.ts',
      }),
    )
    expectViolationsAt(error, [
      { environment: 'client', use: 'src/a.ts:1:20' },
      { environment: 'client', use: 'src/entry.ts:2:23' },
    ])
  })

  const globbing = (patterns: string) => ({
    'src/lib/db.server.ts': db,
    ...util,
    'src/entry.ts': `const modules = import.meta.glob(${patterns}, { eager: true })
export const read = () => Object.keys(modules)
`,
  })

  test('a pattern import of a denied file fails the build at the file, naming the importer', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: globbing(`'./lib/*.ts'`),
        entry: 'src/entry.ts',
      }),
    )
    expectFileReported(error, 'src/lib/db.server.ts', importedBy)
  })

  test('a negative pattern naming the denied file leaves it out: no violation, and the client has none of it', async () => {
    const build = await buildStart({
      bundler,
      files: globbing(`['./lib/*.ts', '!./lib/db.server.ts']`),
      entry: 'src/entry.ts',
    })
    expect(build.violations).toEqual([])
    expect(build.client.where('MARK_DB')).toBe('nowhere')
    const { result } = await build.client.run('return entry.read()')
    expect(result).toEqual(['./lib/util.ts'])
  })

  const required = (load: string) => ({
    'src/lib/db.server.ts': db,
    'src/entry.ts': `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
declare const require: any
export const load = ${load}
`,
  })

  test('a require() of a denied file fails the build at the file, naming the importer', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: required(`() => require('./lib/db.server').db()`),
        entry: 'src/entry.ts',
      }),
    )
    expectFileReported(error, 'src/lib/db.server.ts', importedBy)
  })

  test.each([
    [
      'createServerOnlyFn',
      `createServerOnlyFn(() => require('./lib/db.server').db())`,
    ],
    [
      "a server function's handler",
      `createServerFn().handler(async () => require('./lib/db.server').db())`,
    ],
  ])(
    'the require() inside %s builds, and the client has none of the file',
    async (_, load) => {
      const build = await buildStart({
        bundler,
        files: required(load),
        entry: 'src/entry.ts',
      })
      expect(build.violations).toEqual([])
      expect(build.client.where('MARK_DB')).toBe('nowhere')
      expect(build.ssr.where('MARK_DB')).not.toBe('nowhere')
    },
  )

  const context = (regExp: string) => ({
    'src/lib/db.server.ts': db,
    ...util,
    'src/entry.ts': `const ctx = (import.meta as any).webpackContext('./lib', { recursive: false, regExp: ${regExp} })
export const read = () => ctx.keys()
`,
  })

  test.runIf(bundler === 'rsbuild')(
    'a webpack context through a cast of import.meta fails the build at the file, naming the importer, and a narrower regExp leaves the file out',
    async () => {
      const error = await rejection(
        buildStart({
          bundler,
          files: context('/\\.ts$/'),
          entry: 'src/entry.ts',
        }),
      )
      expectFileReported(error, 'src/lib/db.server.ts', importedBy)
      const build = await buildStart({
        bundler,
        files: context('/util\\.ts$/'),
        entry: 'src/entry.ts',
      })
      expect(build.violations).toEqual([])
      expect(build.client.where('MARK_DB')).toBe('nowhere')
      const { result } = await build.client.run('return entry.read()')
      expect(result).toEqual(['./util.ts'])
    },
  )

  test.runIf(bundler === 'rsbuild')(
    'a require.context of a denied file fails the build at the file, naming the importer',
    async () => {
      const entry = `declare const require: any
const ctx = require.context('./lib', false, /\\.ts$/)
export const read = () => ctx.keys()
`
      const error = await rejection(
        buildStart({
          bundler,
          files: {
            'src/lib/db.server.ts': db,
            ...util,
            'src/entry.ts': entry,
          },
          entry: 'src/entry.ts',
        }),
      )
      expectFileReported(error, 'src/lib/db.server.ts', importedBy)
    },
  )

  test.each([
    { name: 'an import', second: `import '@tanstack/react-start/client-only'` },
    {
      name: 'a re-export',
      second: `export * from '@tanstack/react-start/client-only'`,
    },
    // S08 C8: a type-only import marks nothing
    {
      name: 'after a type-only import of a marker',
      before: `import type {} from "@tanstack/react-start/client-only"\n`,
      second: `import '@tanstack/react-start/client-only'`,
    },
  ])(
    'a marker conflict fails the build at the second marker ($name)',
    async ({ before = '', second }) => {
      const both = `${before}import '@tanstack/react-start/server-only'
${second}
export const both = 1
`
      const error = await rejection(
        buildStart({
          bundler,
          files: {
            'src/both.ts': both,
            'src/entry.ts': `import { both } from './both'\nexport const read = () => both\n`,
          },
          entry: 'src/entry.ts',
        }),
      )
      const conflict = expectDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/both.ts',
        root: error.root,
        position: diagnosticPosition(
          both,
          `'@tanstack/react-start/client-only'`,
        ),
      })
      const first = diagnosticPosition(
        both,
        `'@tanstack/react-start/server-only'`,
      )
      expect(conflict.text).toContain(
        `"@tanstack/react-start/server-only" (src/both.ts:${first.line}:${first.column})`,
      )
    },
  )

  // S08 C10: a star re-export is a barrel too
  test.each([
    {
      name: 'a named re-export',
      reexport: `export { db } from './lib/db.server'`,
    },
    { name: 'a star re-export', reexport: `export * from './lib/db.server'` },
  ])(
    'a barrel re-exporting a denied file: the report suggests splitting it ($name)',
    async ({ reexport }) => {
      const error = await rejection(
        buildStart({
          bundler,
          files: {
            'src/lib/db.server.ts': db,
            'src/barrel.ts': `${reexport}\nexport const safe = () => 'safe'\n`,
            'src/entry.ts': `import { db } from './barrel'\nexport const read = () => db()\n`,
          },
          entry: 'src/entry.ts',
        }),
      )
      expect(error.diagnostics.map(({ text }) => text).join('\n')).toContain(
        '"Mixed Barrels"',
      )
    },
  )

  test('a marker violation reports the marker import of the marked module, not a mention in a comment', async () => {
    const marked = `// a file that imports '@tanstack/react-start/client-only' is client-only
import { useState } from 'react'
import '@tanstack/react-start/client-only'
export const useCount = () => useState(0)
`
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/count.ts': marked,
          'src/entry.ts': `import { useCount } from './count'\nexport const read = () => useCount\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/count.ts',
      root: error.root,
      position: diagnosticPosition(
        marked,
        marked.lastIndexOf(`'@tanstack/react-start/client-only'`),
      ),
    })
  })

  describe.each([
    { framework: 'react' as const, config: {} },
    { framework: 'solid' as const, config: solidAppConfig },
  ])('$framework', ({ framework, config }) => {
    const router = `@tanstack/${framework}-router`

    test('a server render of a *.client.* component fails the build at its import', async () => {
      const error = await rejection(
        buildStart({
          bundler,
          framework,
          ...config,
          files: {
            'src/widget.client.tsx': widget,
            'src/entry.tsx': `import { Widget } from './widget.client'
export const Page = () => <div><Widget /></div>
`,
          },
          entry: 'src/entry.tsx',
        }),
      )
      expectViolationsAt(error, [
        { environment: 'server', use: 'src/entry.tsx:1:24' },
      ])
    })

    test.each([
      {
        use: 'as an element',
        page: `export const Page = () => (
  <div>
    <ClientOnly fallback={<span>loading</span>}>
      <Widget />
    </ClientOnly>
  </div>
)`,
      },
      {
        use: 'as a route option',
        page: `export const options = {
  component: () => (
    <ClientOnly fallback={<span>loading</span>}>
      <Widget />
    </ClientOnly>
  ),
}`,
      },
    ])(
      'rendered $use inside <ClientOnly>, it builds and only the client has the component',
      async ({ page }) => {
        const build = await buildStart({
          bundler,
          framework,
          ...config,
          files: {
            'src/widget.client.tsx': widget,
            'src/entry.tsx': `import { ClientOnly } from '${router}'
import { Widget } from './widget.client'
${page}
`,
          },
          entry: 'src/entry.tsx',
        })
        expect(build.violations).toEqual([])
        expect(build.ssr.where('MARK_WIDGET')).toBe('nowhere')
        expect(build.client.where('MARK_WIDGET')).not.toBe('nowhere')
      },
    )
  })

  // React only below: the analysis choosing the suggestion is the same for every framework.
  test.each([
    {
      name: "inside the app's own ClientOnly component",
      entry: `import { ClientOnly } from './ClientOnly'
import { Widget } from './widget.client'
export const Page = () => <div><ClientOnly><Widget /></ClientOnly></div>
`,
    },
    {
      name: "as the router's <ClientOnly> fallback",
      entry: `import * as Router from '@tanstack/react-router'
import { Widget } from './widget.client'
export const Page = () => <Router.ClientOnly fallback={<Widget />}><div>Ready</div></Router.ClientOnly>
`,
    },
  ])(
    "rendered $name, the report suggests the router's <ClientOnly>",
    async ({ entry }) => {
      const error = await rejection(
        buildStart({
          bundler,
          files: {
            'src/widget.client.tsx': widget,
            'src/ClientOnly.tsx': `import { useEffect, useState } from 'react'
export function ClientOnly(props: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted ? props.children : null
}
`,
            'src/entry.tsx': entry,
          },
          entry: 'src/entry.tsx',
        }),
      )
      const { line, column } = diagnosticPosition(
        entry,
        entry.indexOf('Widget />'),
      )
      expect(error.diagnostics.map((d) => d.text).join('\n')).toContain(
        `<Widget> renders it on the server (src/entry.tsx:${line}:${column}): render it inside <ClientOnly fallback={...}><Widget /></ClientOnly> (ClientOnly from @tanstack/react-router)`,
      )
    },
  )

  test.each([
    {
      value: 'an instantiation expression',
      module: `import { Widget } from './widget.client'
export const options = { component: Widget<{}> }
`,
      use: 'src/entry.tsx:1:24',
    },
    {
      value: 'an optional chain',
      module: `import * as UI from './widget.client'
export const options = { component: UI?.Widget }
`,
      use: 'src/entry.tsx:1:21',
    },
  ])(
    'a server render of a *.client.* component as a route option through $value fails the build at its import',
    async ({ module, use }) => {
      const error = await rejection(
        buildStart({
          bundler,
          files: {
            'src/widget.client.tsx': widget,
            'src/entry.tsx': module,
          },
          entry: 'src/entry.tsx',
        }),
      )
      expectViolationsAt(error, [{ environment: 'server', use }])
    },
  )

  test('rendered as a namespace member in a route option inside <ClientOnly>, it builds and only the client has the component', async () => {
    const build = await buildStart({
      bundler,
      files: {
        'src/widget.client.tsx': widget,
        'src/entry.tsx': `import { ClientOnly } from '@tanstack/react-router'
import * as UI from './widget.client'
export const options = {
  component: () => (
    <ClientOnly fallback={<span>loading</span>}>
      <UI.Widget />
    </ClientOnly>
  ),
}
`,
      },
      entry: 'src/entry.tsx',
    })
    expect(build.violations).toEqual([])
    expect(build.ssr.where('MARK_WIDGET')).toBe('nowhere')
    expect(build.client.where('MARK_WIDGET')).not.toBe('nowhere')
  })

  test('a component rendered in erased client-only code and as a route option: the report names the option, and wrapping it builds', async () => {
    const entry = (
      errorComponent: string,
    ) => `import { ClientOnly } from '@tanstack/react-router'
import { createClientOnlyFn } from '@tanstack/react-start'
import { Widget } from './widget.client'
export const preview = createClientOnlyFn(() => <Widget />)
export const options = { errorComponent: ${errorComponent} }
`
    const initial = entry('Widget')
    const error = await rejection(
      buildStart({
        bundler,
        files: { 'src/widget.client.tsx': widget, 'src/entry.tsx': initial },
        entry: 'src/entry.tsx',
      }),
    )
    expectViolationsAt(error, [
      { environment: 'server', use: 'src/entry.tsx:3:24' },
    ])
    const at = (needle: number) => ({
      severity: 'error' as const,
      file: 'src/entry.tsx',
      root: error.root,
      position: diagnosticPosition(initial, needle),
    })
    expectDiagnostic(error.diagnostics, at(initial.lastIndexOf('Widget')))
    expectNoDiagnostic(
      error.diagnostics,
      at(initial.indexOf('Widget', initial.indexOf('<'))),
    )
    const build = await buildStart({
      bundler,
      files: {
        'src/widget.client.tsx': widget,
        'src/entry.tsx': entry(
          '() => <ClientOnly fallback={<span>loading</span>}><Widget /></ClientOnly>',
        ),
      },
      entry: 'src/entry.tsx',
    })
    expect(build.violations).toEqual([])
    expect(build.ssr.where('MARK_WIDGET')).toBe('nowhere')
    expect(build.client.where('MARK_WIDGET')).not.toBe('nowhere')
  })
})
