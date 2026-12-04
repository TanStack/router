/**
 * A module that is no route keeps what one loader of the app hands the
 * next with it (the callback's fourth argument, the loader metadata): the
 * router's loader runs between them and passes the module through.
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { build, rootRoute } from '../build-harness'

const files = {
  'routes/__root.tsx': rootRoute,
  'about.js': `/** @title About */\nexport const page = 'about'\n`,
  'entry.ts': `export { routeTree } from './routeTree.gen'
// @ts-expect-error (the app's loader adds the export)
export { title } from './about.js'
`,
  'title-loader.cjs': `module.exports = function (source) {
  this.callback(null, source, undefined, { title: /@title (\\w+)/.exec(source)[1] })
}
`,
  'export-title-loader.cjs': `module.exports = function (source, map, meta) {
  this.callback(null, source + '\\nexport const title = ' + JSON.stringify(meta?.title) + '\\n', map)
}
`,
}

/** The app's rules: a pre-loader reads the title, a normal loader exports it. */
const titleRules = {
  apply(compiler: {
    context: string
    options: { module: { rules: Array<Record<string, unknown>> } }
  }) {
    const loader = (file: string) => path.join(compiler.context, file)
    compiler.options.module.rules.push(
      {
        test: /about\.js$/,
        enforce: 'pre',
        loader: loader('title-loader.cjs'),
      },
      { test: /about\.js$/, loader: loader('export-title-loader.cjs') },
    )
  },
}

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test('a loader receives the metadata the loader before the router’s handed on', async () => {
    const { tanstackRouter } = await import(`../../src/${bundler}`)
    const app = await build({
      bundler,
      env: 'client',
      files,
      routerPlugins: (config) => [titleRules, tanstackRouter(config)],
    })
    expect((await app.run(`return entry.title`)).result).toBe('About')
  })
})
