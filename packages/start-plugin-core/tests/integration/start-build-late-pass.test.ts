/**
 * A module another plugin compiles to JavaScript from a non-JavaScript file
 * (`.mdx` on Vite and Rsbuild) that uses Start (SPEC J4.12, G5) is compiled
 * like any module of the app: its handler stays on the server and the client
 * calls it by id.
 */
import { createRequire } from 'node:module'
import mdx from '@mdx-js/rollup'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../file-end'
import {
  StartBuildError,
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import type { StartBuild, StartBuildOptions } from '../build-harness'

const require = createRequire(import.meta.url)

const files = {
  'src/page.mdx': `# A page

Some *prose*.

import { createServerFn } from '@tanstack/react-start'
import { Link } from '@tanstack/react-router'
export const fn = createServerFn().handler(async () => 'MARK_MDX_HANDLER')
export const home = () => <Link to="/">home</Link>
`,
  'src/b.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
  'src/alias.ts': `export { createServerOnlyFn as only } from '@tanstack/react-start'
`,
  'src/finish.mdx': `import { base } from './b'
import { only } from './alias'
export const finished = base.handler(async () => 'MARK_MDX_FINISHED')
export const optional = base.handler?.(async () => 'MARK_MDX_OPTIONAL')
export const serverOnly = only(() => 'MARK_MDX_SERVER_ONLY')
`,
  'src/entry.ts': `export { fn } from './page.mdx'
export { finished, optional, serverOnly } from './finish.mdx'
`,
  'src/ssr-entry.ts': `export { fn } from './page.mdx'
export { finished, optional, serverOnly } from './finish.mdx'
${callByIdExports}`,
}

const mdxConfig = {
  viteConfig: { plugins: [{ enforce: 'pre', ...mdx() }] },
  rsbuildConfig: {
    tools: {
      rspack: {
        module: {
          rules: [
            {
              test: /\.mdx$/,
              use: [{ loader: require.resolve('@mdx-js/loader') }],
            },
          ],
        },
      },
    },
  },
} satisfies Pick<StartBuildOptions, 'viteConfig' | 'rsbuildConfig'>

describe.each(startBundlers)('%s build', (bundler) => {
  let build: StartBuild
  const openBuild = closeAfterAll()
  beforeAll(async () => {
    build = await openBuild(() =>
      buildStartShared({
        bundler,
        files,
        entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        ...mdxConfig,
      }),
    )
  }, 60_000)

  test('the client calls an MDX module’s server fn by its id, without its handler', async () => {
    expect(build.client.where('MARK_MDX_HANDLER')).toBe('nowhere')
    const url = (await build.client.run(`return entry.fn.url`)).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_MDX_HANDLER')
  })

  test.each([
    { name: 'finishing', exported: 'finished', mark: 'MARK_MDX_FINISHED' },
    {
      name: 'finishing in an optional call',
      exported: 'optional',
      mark: 'MARK_MDX_OPTIONAL',
    },
  ])(
    'a module $name an imported builder keeps its handler on the server too',
    async ({ exported, mark }) => {
      expect(build.client.where(mark)).toBe('nowhere')
      const url = (await build.client.run(`return entry.${exported}.url`))
        .result
      const { result } = await build.ssr.run(
        `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
      )
      expect(result).toBe(mark)
    },
  )

  test('a module passing a function to an imported server-only factory runs it on the server only', async () => {
    expect(build.client.where('MARK_MDX_SERVER_ONLY')).toBe('nowhere')
    expect((await build.ssr.run(`return entry.serverOnly()`)).result).toBe(
      'MARK_MDX_SERVER_ONLY',
    )
    expect(
      (
        await build.client.run(`if (typeof entry.serverOnly !== 'function') {
  return typeof entry.serverOnly
}
try {
  entry.serverOnly()
  return 'ran'
} catch (error) {
  return error instanceof Error ? error.message : String(error)
}`)
      ).result,
    ).toBe('createServerOnlyFn() functions can only be called on the server!')
  })

  test.each([
    {
      name: 'its own builder',
      mdx: `# Page

import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
      at: 'base =',
    },
    {
      name: 'a re-export of a builder',
      mdx: `# Page

export { base } from './b'
`,
      at: 'base',
    },
    {
      name: 'a star of a module with a builder',
      mdx: `# Page

export * from './b'
`,
      at: 'export *',
    },
    {
      name: 'the package namespace it imports',
      mdx: `# Page

import * as Start from '@tanstack/react-start'
export { Start }
`,
      at: 'Start }',
      entry: `import { Start } from './page.mdx'
export const fn = Start.createServerFn().handler(async () => 'MARK_MDX_FINISHED')
`,
    },
  ])(
    'a module exporting $name fails the client build at the export: an importer cannot follow it',
    async ({ mdx: source, at, entry }) => {
      const error: unknown = await buildStart({
        bundler,
        files: {
          'src/b.ts': files['src/b.ts'],
          'src/page.mdx': source,
          'src/entry.ts':
            entry ??
            `import { base } from './page.mdx'
export const fn = base.handler(async () => 'MARK_MDX_FINISHED')
`,
        },
        entry: 'src/entry.ts',
        ...mdxConfig,
      }).then(
        (build) =>
          expect.fail(
            `the build succeeded; the handler's text is ${build.client.where('MARK_MDX_FINISHED')} in the client bundle`,
          ),
        (e: unknown) => e,
      )
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      const position = diagnosticPosition(source, at)
      expectDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/page.mdx',
        root: error.root,
        position,
      })
      // Rsbuild prints `1:1` for a diagnostic without a position; line 1 is the
      // heading.
      for (let other = 2; other <= 12; other++) {
        if (other !== position.line) {
          expectNoDiagnostic(
            error.diagnostics,
            {
              severity: 'error',
              file: 'src/page.mdx',
              root: error.root,
              position: { line: other },
            },
            `a diagnostic at line ${other}`,
          )
        }
      }
    },
  )
})

describe('vite build of a module another plugin hands over as TypeScript', () => {
  const asTypeScript = {
    viteConfig: {
      plugins: [
        {
          name: 'foo-as-typescript',
          transform: {
            filter: { id: /\.foo$/ },
            handler: (code: string) => ({ code, moduleType: 'ts' }),
          },
        },
      ],
    },
  } satisfies Pick<StartBuildOptions, 'viteConfig'>

  test('compiles its server fn: the client calls it by its id, without its handler', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: {
        'src/page.foo': `import { createServerFn } from '@tanstack/react-start'
const label: string = 'MARK_FOO_HANDLER'
export const fn = createServerFn().handler(async (): Promise<string> => label)
`,
        'src/entry.ts': `export { fn } from './page.foo'\n`,
        'src/ssr-entry.ts': `export { fn } from './page.foo'\n${callByIdExports}`,
      },
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
      ...asTypeScript,
    })
    expect(build.client.where('MARK_FOO_HANDLER')).toBe('nowhere')
    const url = (await build.client.run(`return entry.fn.url`)).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_FOO_HANDLER')
  })

  test.each([
    { name: 'Config', declaration: 'namespace Config' },
    { name: 'Config', declaration: 'namespace /* units */ Config' },
    { name: 'Δ', declaration: 'namespace Δ' },
  ])(
    'keeps the exported members of $declaration that only erased code reads',
    async ({ name, declaration }) => {
      const build = await buildStart({
        bundler: 'vite',
        files: {
          'src/math.foo': `import { createServerOnlyFn } from '@tanstack/react-start'
export ${declaration} {
  export const a = 1, b = Number('2')
  export const { c, d } = { c: 3, d: 4 }
  export const sum = createServerOnlyFn(() => b + d)
}
`,
          'src/entry.ts': `import { ${name} as C } from './math.foo'
export const result = [C.a, C.b, C.c, C.d]
`,
        },
        entry: 'src/entry.ts',
        ...asTypeScript,
      })
      expect((await build.client.run('return entry.result')).result).toEqual([
        1, 2, 3, 4,
      ])
    },
  )

  test.each([
    {
      name: 'a namespace',
      declaration: `export namespace /* prices */ Prices {
  export const low = 1, high = 2
}
`,
      values: 'Prices.low, Prices.high',
    },
    {
      name: 'a module augmentation',
      declaration: `declare module 'x' {
  export const low: number, high: number
}
`,
      values: '1, 2',
    },
  ])(
    'builds $name beside a client-only fn',
    async ({ declaration, values }) => {
      const build = await buildStart({
        bundler: 'vite',
        files: {
          'src/prices.foo': `import { createClientOnlyFn } from '@tanstack/react-start'
${declaration}const getLimit = createClientOnlyFn(() => 10)
export function read() {
  return [${values}, getLimit()]
}
`,
          'src/entry.ts': `export { read } from './prices.foo'\n`,
          'node_modules/x/package.json': JSON.stringify({
            name: 'x',
            main: 'index.js',
            types: 'index.d.ts',
          }),
          'node_modules/x/index.js': 'exports.unit = 1\n',
          'node_modules/x/index.d.ts': 'export const unit: number\n',
        },
        entry: 'src/entry.ts',
        ...asTypeScript,
      })
      expect((await build.client.run('return entry.read()')).result).toEqual([
        1, 2, 10,
      ])
    },
  )

  test.each([
    {
      name: 'a namespace exporting one name per statement',
      declaration: `export namespace Values {
  export const label: string = 'ok'
}
`,
      expression: 'Values.label',
    },
    {
      name: 'a comment naming a namespace',
      declaration: '// namespace Example {\n',
      expression: "'ok' as string",
    },
    {
      name: 'a string naming a namespace',
      declaration: "const example = 'namespace Example {'\n",
      expression: "'ok' as string",
    },
  ])(
    'builds one that names a router package with $name',
    async ({ declaration, expression }) => {
      const build = await buildStart({
        bundler: 'vite',
        files: {
          'src/thing.foo': `import { createMemoryHistory } from '@tanstack/react-router'
${declaration}export const value: string = createMemoryHistory({
  initialEntries: ['/' + (${expression})],
}).location.pathname
`,
          'src/entry.ts': `export { value } from './thing.foo'\n`,
        },
        entry: 'src/entry.ts',
        ...asTypeScript,
      })
      expect((await build.client.run('return entry.value')).result).toBe('/ok')
    },
  )

  test('builds one that names a router package', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: {
        'src/page.foo': `import { createMemoryHistory } from '@tanstack/react-router'
export const value: string = createMemoryHistory({
  initialEntries: ['/MARK_FOO_TYPED'],
}).location.pathname
`,
        'src/entry.ts': `export { value } from './page.foo'\n`,
      },
      entry: 'src/entry.ts',
      ...asTypeScript,
    })
    expectNoDiagnostic(build.diagnostics, {
      file: 'src/page.foo',
      root: build.root,
    })
    expect((await build.client.run('return entry.value')).result).toBe(
      '/MARK_FOO_TYPED',
    )
  })

  test('leaves text another plugin compiles later to the bundler, though it names a router package', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: {
        'src/readme.md': `# Usage

To link: \`import { Link } from '@tanstack/react-router'\`.
`,
        'src/entry.ts': `import readme from './readme.md'\nexport const text = readme\n`,
      },
      entry: 'src/entry.ts',
      viteConfig: {
        plugins: [
          {
            name: 'markdown-as-text',
            enforce: 'post',
            transform: {
              filter: { id: /\.md$/ },
              handler: (code: string) => ({
                code: `export default ${JSON.stringify(code)}`,
              }),
            },
          },
        ],
      },
    })
    expectNoDiagnostic(build.diagnostics, {
      file: 'src/readme.md',
      root: build.root,
    })
    expect((await build.client.run('return entry.text')).result).toContain(
      '# Usage',
    )
  })

  test('leaves it to the bundler when it names none', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: {
        'src/page.foo': `const label: string = 'MARK_FOO_VALUE'
export const value = label
`,
        'src/entry.ts': `export { value } from './page.foo'\n`,
      },
      entry: 'src/entry.ts',
      ...asTypeScript,
    })
    expectNoDiagnostic(build.diagnostics, {
      file: 'src/page.foo',
      root: build.root,
    })
    expect((await build.client.run('return entry.value')).result).toBe(
      'MARK_FOO_VALUE',
    )
  })
})

describe.each(startBundlers)(
  '%s build, an MDX module the compiler cannot parse',
  (bundler) => {
    // (MDX's own parser rejects such code too: the file is a script)
    const asScript = {
      viteConfig: {
        plugins: [
          {
            name: 'mdx-as-script',
            transform: {
              filter: { id: /\.mdx$/ },
              handler: (code: string) => ({ code, moduleType: 'ts' }),
            },
          },
        ],
      },
      rsbuildConfig: {
        tools: {
          rspack: {
            module: { rules: [{ test: /\.mdx$/, type: 'javascript/auto' }] },
          },
        },
      },
    } satisfies Pick<StartBuildOptions, 'viteConfig' | 'rsbuildConfig'>
    /** A statement the compiler's parser rejects and the bundler accepts. */
    const rejected = {
      vite: 'export const odd = (n: any) => 1 == 2 + n as any * 3',
      rsbuild: 'export const odd = /x/gg',
    }

    test('fails the client build at the module', async () => {
      const error = await buildStart({
        bundler,
        files: {
          'src/b.ts': files['src/b.ts'],
          'src/odd.mdx': `import { base } from './b'
export const finished = base.handler(async () => 'MARK_ODD_HANDLER')
${rejected[bundler]}
`,
          'src/entry.ts': `export { finished } from './odd.mdx'\n`,
        },
        entry: 'src/entry.ts',
        ...asScript,
      }).then(
        () => expect.fail('the build succeeded'),
        (e: unknown) => e,
      )
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      expectDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/odd.mdx',
        root: error.root,
      })
    })
  },
)

describe('rsbuild build, an MDX module imported as its text', () => {
  test('the text is not compiled; the module is', async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/page.mdx': `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_SOURCE_HANDLER')
`,
        'src/entry.ts': `export { fn } from './page.mdx'
// @ts-expect-error (a text module)
export { default as text } from './page.mdx?raw'
`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: {
        tools: {
          rspack: {
            module: {
              rules: [
                {
                  test: /\.mdx$/,
                  use: [{ loader: require.resolve('@mdx-js/loader') }],
                },
                { resourceQuery: /^\?raw$/, type: 'asset/source' },
              ],
            },
          },
        },
      },
    })
    const { result } = await build.client.run(
      'return [String(entry.text), typeof entry.fn.url]',
    )
    const [text, url] = result as [string, string]
    expect(text).toContain('MARK_SOURCE_HANDLER')
    expect(url).toBe('string')
  })
})

describe('rsbuild build, a module the app types as JSON', () => {
  test('is Rspack’s to parse: the client gets the object', async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/help.mdx': `{"content":"import and export","title":"MARK_JSON_TITLE"}`,
        'src/entry.ts': `// @ts-expect-error (a JSON module)
export { default as help } from './help.mdx'
`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: {
        tools: {
          rspack: {
            module: { rules: [{ test: /\.mdx$/, type: 'json' }] },
          },
        },
      },
    })
    const { result } = await build.client.run('return entry.help.title')
    expect(result).toBe('MARK_JSON_TITLE')
  })
})

const fooPage = `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_FOO_HANDLER')
`
const fooRule = {
  rsbuildConfig: {
    tools: {
      rspack: {
        module: { rules: [{ test: /\.foo$/, type: 'javascript/auto' }] },
      },
    },
  },
}

describe('rsbuild build, a module of a file type the late pass does not read', () => {
  test('fails the build naming the file when it uses Start', async () => {
    const error = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/page.foo': fooPage,
        'src/entry.ts': `// @ts-expect-error (a module of an app rule)
export { fn } from './page.foo'
`,
      },
      entry: 'src/entry.ts',
      ...fooRule,
    }).then(
      () => expect.fail('the build succeeded'),
      (e: unknown) => e,
    )
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/page.foo',
      root: error.root,
    })
  })

  test('builds a CSS module and an SVG', async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/a.module.css': `.a { color: red; }\n`,
        'src/icon.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>\n`,
        'src/entry.ts': `// @ts-expect-error (a CSS module)
import styles from './a.module.css'
// @ts-expect-error (an asset)
import icon from './icon.svg'
export const parts = [typeof styles.a, typeof icon]
`,
      },
      entry: 'src/entry.ts',
    })
    expectNoDiagnostic(build.diagnostics, { severity: 'error' })
    expect((await build.client.run('return entry.parts')).result).toEqual([
      'string',
      'string',
    ])
  })

  test('builds a module whose text quotes a Start package it does not import', async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/sample.txt': `import { createServerFn } from '@tanstack/react-start'\n`,
        'src/text-loader.cjs': `module.exports = function (source) {
  return 'export default ' + JSON.stringify(source)
}
`,
        'src/entry.ts': `// @ts-expect-error (a text module)
export { default as sample } from './sample.txt'
`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: {
        tools: {
          rspack: {
            module: {
              rules: [
                {
                  test: /\.txt$/,
                  type: 'javascript/auto',
                  use: [{ loader: './src/text-loader.cjs' }],
                },
              ],
            },
          },
        },
      },
    })
    expectNoDiagnostic(build.diagnostics, { severity: 'error' })
    expect((await build.client.run('return entry.sample')).result).toContain(
      '@tanstack/react-start',
    )
  })

  test('builds an SSR-only module importing a runtime entry point; fails the client importing it', async () => {
    const response = `import { createServerEntry } from '@tanstack/react-start/server'
export const handler = createServerEntry({
  fetch: () => new Response('server ready'),
})
`
    const es6Rule = {
      rsbuildConfig: {
        tools: {
          rspack: {
            module: { rules: [{ test: /\.es6$/, type: 'javascript/auto' }] },
          },
        },
      },
    }
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/response.es6': response,
        'src/entry.ts': `export const page = 'client'\n`,
        'src/ssr-entry.ts': `// @ts-expect-error (a module of an app rule)
export { handler } from './response.es6'
`,
      },
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
      ...es6Rule,
    })
    const { result } = await build.ssr.run(
      `const response = await entry.handler.fetch(new Request('http://localhost/'))
return [response.status, await response.text()]`,
    )
    expect(result).toEqual([200, 'server ready'])
    const error = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/response.es6': response,
        'src/entry.ts': `// @ts-expect-error (a module of an app rule)
export { handler } from './response.es6'
`,
      },
      entry: 'src/entry.ts',
      ...es6Rule,
    }).then(
      () => expect.fail('the build succeeded'),
      (e: unknown) => e,
    )
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/response.es6',
      root: error.root,
    })
  })

  test('fails the build naming the file when an inline match resource names a script for it', async () => {
    const error = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/page.foo': fooPage,
        'src/pass.cjs': `module.exports = function (source) {
  return source
}
`,
        'src/entry.ts': `// @ts-expect-error (a module of an inline match resource)
export { fn } from './page.foo.js!=!./pass.cjs!./page.foo'
`,
      },
      entry: 'src/entry.ts',
    }).then(
      (build) =>
        expect.fail(
          `the build succeeded; the handler's text is ${build.client.where('MARK_FOO_HANDLER')} in the client bundle`,
        ),
      (e: unknown) => e,
    )
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/page.foo',
      root: error.root,
    })
  })

  test('fails the build when another module of the same file is clean', async () => {
    const error = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/page.foo': fooPage,
        'src/clean-loader.cjs': `module.exports = function () {
  return "export default 'MARK_CLEAN'"
}
`,
        'src/entry.ts': `// @ts-expect-error (a module of an app rule)
export { fn } from './page.foo'
// @ts-expect-error (a loader's module)
export { default as clean } from '!!./clean-loader.cjs!./page.foo'
`,
      },
      entry: 'src/entry.ts',
      ...fooRule,
    }).then(
      () => expect.fail('the build succeeded'),
      (e: unknown) => e,
    )
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    expectDiagnostic(error.diagnostics, {
      severity: 'error',
      file: 'src/page.foo',
      root: error.root,
    })
  })
})

// A Markdown module using no Start API, whose loader hands the next loader
// its title as loader metadata (the callback's fourth argument): the late
// pass runs between them and passes the module on with it.
describe('rsbuild build, a loader’s metadata of a module the late pass reads', () => {
  test('reaches the next loader', async () => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/about.md': `# About\n`,
        'src/md-loader.cjs': `module.exports = function (source) {
  const title = /^# (.*)$/m.exec(source)[1]
  this.callback(null, 'export default ' + JSON.stringify(source), undefined, { title })
}
`,
        'src/title-loader.cjs': `module.exports = function (source, map, meta) {
  this.callback(null, source + '\\nexport const title = ' + JSON.stringify(meta?.title) + '\\n', map)
}
`,
        'src/entry.ts': `// @ts-expect-error (a Markdown module)
export { title } from './about.md'
`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: {
        tools: {
          rspack: (config) => {
            // (first: its post loader runs after the late pass's)
            config.module.rules!.unshift(
              {
                test: /\.md$/,
                type: 'javascript/auto',
                use: [{ loader: './src/md-loader.cjs' }],
              },
              {
                test: /\.md$/,
                enforce: 'post',
                use: [{ loader: './src/title-loader.cjs' }],
              },
            )
          },
        },
      },
    })
    expect((await build.client.run('return entry.title')).result).toBe('About')
  })
})
