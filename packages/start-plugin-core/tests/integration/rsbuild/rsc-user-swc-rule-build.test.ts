/**
 * An Rsbuild RSC build of an app whose SWC rule applies to the modules a
 * layer of its own imports (`issuerLayer: 'preview'`): Start's RSC options
 * keep the rule's conditions, so a module of ordinary server code is
 * compiled without the preview rule's options.
 */
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { documentRootFile, routerFile } from '../../request-probe'
import { rsbuildRscLinks } from '../../start-plugins'
import type { RsbuildPlugin } from '@rsbuild/core'

const previewRules: RsbuildPlugin = {
  name: 'test:preview-build-flags',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push(
          { resourceQuery: /preview/, layer: 'preview' },
          {
            test: /channel\.ts$/,
            issuerLayer: 'preview',
            use: [
              {
                loader: 'builtin:swc-loader',
                options: {
                  jsc: {
                    parser: { syntax: 'typescript' },
                    transform: {
                      optimizer: {
                        globals: { vars: { PREVIEW_CHANNEL: 'true' } },
                      },
                    },
                  },
                },
              },
            ],
          },
        )
      },
    })
  },
}

test('a server fn reads the helper both as ordinary server code and through the preview layer', async () => {
  const build = await buildStart({
    bundler: 'rsbuild',
    files: {
      'src/router.tsx': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'src/channel.ts': `declare const PREVIEW_CHANNEL: boolean | undefined
export function channel() {
  return typeof PREVIEW_CHANNEL !== 'undefined' && PREVIEW_CHANNEL
    ? 'PREVIEW_MODE'
    : 'STABLE_MODE'
}
`,
      'src/preview.ts': `export { channel } from './channel'\n`,
      'src/card.ts': `import { createServerFn } from '@tanstack/react-start'
import { channel } from './channel'
// @ts-expect-error (a module of the app's preview layer)
import { channel as previewChannel } from './preview?preview'
export const getCard = createServerFn().handler(
  () => channel() + '/' + previewChannel(),
)
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getCard } from '../card'
export const Route = createFileRoute('/')({
  loader: () => getCard(),
  component: () => <main data-testid="card">{Route.useLoaderData()}</main>,
})
`,
      'src/entry.ts': `export {}\n`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'react-jsx' },
      }),
    },
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { rsc: { enabled: true } } as never,
    rsbuildConfig: { plugins: [previewRules] },
  })
  const { url } = await build.preview()
  const html = await (await fetch(url)).text()
  expect(html).toContain('STABLE_MODE/PREVIEW_MODE')
})

// An app SWC rule of the `pre` stage, whose TypeScript output a JavaScript-only
// loader of the normal stage reads: the rule keeps its stage under Start's RSC
// options.
const preStageRules: RsbuildPlugin = {
  name: 'test:pre-stage-swc',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push(
          {
            test: /typed\.ts$/,
            enforce: 'pre',
            use: [
              {
                loader: 'builtin:swc-loader',
                options: { jsc: { parser: { syntax: 'typescript' } } },
              },
            ],
          },
          { test: /typed\.ts$/, use: [{ loader: './src/js-only.cjs' }] },
        )
      },
    })
  },
}

test.for([
  {
    module: 'a server fn provider',
    route: `import { createFileRoute } from '@tanstack/react-router'
import { getCard } from '../card'
export const Route = createFileRoute('/')({
  loader: () => getCard(),
  component: () => <main data-testid="card">{Route.useLoaderData()}</main>,
})
`,
  },
  {
    module: 'an ordinary SSR module',
    route: `import { createFileRoute } from '@tanstack/react-router'
import { label } from '../typed'
export const Route = createFileRoute('/')({
  component: () => <main data-testid="card">{label()}</main>,
})
`,
  },
])(
  'an app SWC rule of the pre stage runs before the loaders of the normal stage in $module',
  async ({ route }) => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/router.tsx': routerFile('@tanstack/react-router'),
        'src/routes/__root.tsx': documentRootFile,
        'src/js-only.cjs': `module.exports = function (source) {
  if (/: number/.test(source)) {
    throw new Error('a JavaScript loader received TypeScript')
  }
  return source
}
`,
        'src/typed.ts': `const answer: number = 42
export const label = () => 'ANSWER_' + answer
`,
        'src/card.ts': `import { createServerFn } from '@tanstack/react-start'
import { label } from './typed'
export const getCard = createServerFn().handler(() => label())
`,
        'src/routes/index.tsx': route,
        'src/entry.ts': `export {}\n`,
        'tsconfig.json': JSON.stringify({
          compilerOptions: { jsx: 'react-jsx' },
        }),
      },
      entry: 'src/entry.ts',
      symlinks: rsbuildRscLinks(),
      start: { rsc: { enabled: true } } as never,
      rsbuildConfig: { plugins: [preStageRules] },
    })
    const { url } = await build.preview()
    const html = await (await fetch(url)).text()
    expect(html).toContain('ANSWER_42')
  },
)

// An app SWC rule whose options are a JSON string (Rspack's string form):
// Start's RSC flag keeps them.
const stringOptionsRules: RsbuildPlugin = {
  name: 'test:string-options-swc',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push({
          test: /channel\.ts$/,
          use: [
            {
              loader: 'builtin:swc-loader',
              options: JSON.stringify({
                jsc: {
                  parser: { syntax: 'typescript' },
                  transform: {
                    optimizer: { globals: { vars: { APP_CHANNEL: '"BETA"' } } },
                  },
                },
              }),
            },
          ],
        })
      },
    })
  },
}

test('an app SWC rule with JSON string options keeps them in the client and the server fn provider', async () => {
  const build = await buildStart({
    bundler: 'rsbuild',
    files: {
      'src/router.tsx': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'src/channel.ts': `declare const APP_CHANNEL: string | undefined
export const channel = () =>
  typeof APP_CHANNEL === 'undefined' ? 'NO_CHANNEL' : 'CHANNEL_' + APP_CHANNEL
`,
      'src/card.ts': `import { createServerFn } from '@tanstack/react-start'
import { channel } from './channel'
export const getCard = createServerFn().handler(() => channel())
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getCard } from '../card'
export const Route = createFileRoute('/')({
  loader: () => getCard(),
  component: () => <main data-testid="card">{Route.useLoaderData()}</main>,
})
`,
      'src/entry.ts': `export { channel } from './channel'\n`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'react-jsx' },
      }),
    },
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { rsc: { enabled: true } } as never,
    rsbuildConfig: { plugins: [stringOptionsRules] },
  })
  expect((await build.client.run('return entry.channel()')).result).toBe(
    'CHANNEL_BETA',
  )
  const { url } = await build.preview()
  const html = await (await fetch(url)).text()
  expect(html).toContain('CHANNEL_BETA')
})

// An app rule whose `use` is a function: what it gives is known per module
// only, so Start cannot turn on its RSC option in an SWC loader it gives.
const functionUseRules: RsbuildPlugin = {
  name: 'test:function-use',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push({
          test: /\.legacy\.ts$/,
          use: () => [{ loader: 'builtin:swc-loader' }],
        })
      },
    })
  },
}

test('an app rule whose use is a function: one warning names the rule', async () => {
  const build = await buildStart({
    bundler: 'rsbuild',
    files: {
      'src/router.tsx': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'src/entry.ts': `export {}\n`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'react-jsx' },
      }),
    },
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { rsc: { enabled: true } } as never,
    rsbuildConfig: { plugins: [functionUseRules] },
  })
  // (the build's printed messages: each environment's result lists them all)
  const named = [
    ...build.client.warnings,
    ...build.ssr.warnings,
    ...build.client.consoleMessages,
  ]
    .map((diagnostic) => JSON.stringify(diagnostic))
    .filter((reported) => reported.includes('legacy'))
  expect(named).toEqual([
    expect.stringContaining('Start cannot turn on React Server Components'),
  ])
})

// An app rule of the npm `swc-loader` (not Rspack's builtin one): it hands its
// options to `@swc/core`, which rejects a field it doesn't know
// (`rspackExperiments`). Start's RSC options leave it as written.
const npmSwcLoaderRules: RsbuildPlugin = {
  name: 'test:npm-swc-loader',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push({
          test: /legacy\.js$/,
          use: [{ loader: 'swc-loader', options: { jsc: {} } }],
        })
      },
    })
  },
}

test('an app rule of the npm swc-loader gets its options as written', async () => {
  const build = await buildStart({
    bundler: 'rsbuild',
    files: {
      'src/router.tsx': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': documentRootFile,
      'node_modules/swc-loader/package.json': JSON.stringify({
        name: 'swc-loader',
        main: 'index.js',
      }),
      'node_modules/swc-loader/index.js': `module.exports = function (source) {
  for (const field of Object.keys(this.getOptions())) {
    if (field !== 'jsc') {
      throw new Error('unknown field \`' + field + '\`')
    }
  }
  return source.replace('MARK_SOURCE', 'MARK_LOADED')
}
`,
      'src/legacy.js': `export const label = () => 'MARK_SOURCE'\n`,
      'src/card.ts': `import { createServerFn } from '@tanstack/react-start'
import { label } from './legacy'
export const getCard = createServerFn().handler(() => label())
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getCard } from '../card'
export const Route = createFileRoute('/')({
  loader: () => getCard(),
  component: () => <main data-testid="card">{Route.useLoaderData()}</main>,
})
`,
      'src/entry.ts': `export { label } from './legacy'\n`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'react-jsx' },
      }),
    },
    entry: 'src/entry.ts',
    symlinks: rsbuildRscLinks(),
    start: { rsc: { enabled: true } } as never,
    rsbuildConfig: { plugins: [npmSwcLoaderRules] },
  })
  expect((await build.client.run('return entry.label()')).result).toBe(
    'MARK_LOADED',
  )
  const { url } = await build.preview()
  const html = await (await fetch(url)).text()
  expect(html).toContain('MARK_LOADED')
})

// An app SWC rule wherever the app writes it, however the loader is named:
// Start's RSC option is on in it, so a file with both directives fails the
// build where the RSC transform reads it (the client's code), and only
// there (the server's ordinary code).
const bothDirectives = `'use client'
'use server'
export const both = () => 'MARK_BOTH'
`
const customRule = (loader: string) => ({
  test: /\.custom$/,
  type: 'javascript/auto',
  use: [{ loader, options: { jsc: { parser: { syntax: 'ecmascript' } } } }],
})

async function directivesOutcome(
  rsbuildConfig: Record<string, unknown>,
  importer: 'client' | 'ssr',
): Promise<'refused' | 'built'> {
  const imports = `export { both } from './both.custom'\n`
  try {
    await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/router.tsx': routerFile('@tanstack/react-router'),
        'src/routes/__root.tsx': documentRootFile,
        'src/both.custom': bothDirectives,
        'src/client-entry.ts': importer === 'client' ? imports : 'export {}\n',
        'src/ssr-entry.ts': importer === 'ssr' ? imports : 'export {}\n',
        'tsconfig.json': JSON.stringify({
          compilerOptions: { jsx: 'react-jsx' },
        }),
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      symlinks: rsbuildRscLinks(),
      start: { rsc: { enabled: true } } as never,
      rsbuildConfig,
    })
    return 'built'
  } catch (error) {
    if (
      error instanceof Error &&
      /use client[\s\S]*use server|use server[\s\S]*use client/i.test(
        JSON.stringify((error as { errors?: unknown }).errors ?? error.message),
      )
    ) {
      return 'refused'
    }
    throw error
  }
}

const rulePlugin = (rule: Record<string, unknown>): RsbuildPlugin => ({
  name: 'test:custom-swc-rule',
  setup(api) {
    api.modifyRspackConfig({
      order: 'pre',
      handler(config) {
        config.module.rules!.push(rule as never)
      },
    })
  },
})

test.for([
  {
    name: 'a loader request with a query',
    rsbuildConfig: {
      plugins: [rulePlugin(customRule('builtin:swc-loader?app'))],
    },
  },
  {
    name: 'a rule of tools.rspack',
    rsbuildConfig: {
      tools: {
        rspack: (config: { module: { rules: Array<unknown> } }) => {
          config.module.rules.push(customRule('builtin:swc-loader'))
        },
      },
    },
  },
])(
  'an app SWC rule ($name): a client module with both directives fails the build',
  async ({ rsbuildConfig }) => {
    expect(await directivesOutcome(rsbuildConfig, 'client')).toBe('refused')
  },
)

test('an app SWC rule object both environments share: ordinary server code with both directives builds', async () => {
  // (one object in each environment's rules)
  const rule = customRule('builtin:swc-loader')
  expect(await directivesOutcome({ plugins: [rulePlugin(rule)] }, 'ssr')).toBe(
    'built',
  )
})
