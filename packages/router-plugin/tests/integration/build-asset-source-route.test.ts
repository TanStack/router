/**
 * A route file imported as its text (webpack's and Rspack's `asset/source`)
 * is the file's text, and the route module still splits.
 */
import { describe, expect, test } from 'vitest'
import { build, head, rootRoute } from '../build-harness'

const index = `${head}import { payload } from '../payload'
function Page() {
  return <p>{payload}</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  loader: () => payload,
})
`

const files = {
  'routes/__root.tsx': rootRoute,
  'routes/index.tsx': index,
  'payload.ts': `export const payload = 'MARK_PAYLOAD'\n`,
  'entry.ts': `export { routeTree } from './routeTree.gen'
export { Route } from './routes/index'
// @ts-expect-error (a text module)
export { default as text } from './routes/index.tsx?source'
`,
}

/** The app's rule: `?source` imports are their text (`asset/source`). */
const assetSourceRule = {
  apply(compiler: {
    options: { module: { rules: Array<Record<string, unknown>> } }
  }) {
    const source = /^\?source$/
    for (const rule of compiler.options.module.rules) {
      rule.resourceQuery = { not: [source] }
    }
    compiler.options.module.rules.push({
      resourceQuery: source,
      type: 'asset/source',
    })
  },
}

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test("a route file imported as its text (asset/source) is the file's text, and the route still splits", async () => {
    const { tanstackRouter } = await import(`../../src/${bundler}`)
    const app = await build({
      bundler,
      env: 'client',
      files,
      routerPlugins: (config) => [assetSourceRule, tanstackRouter(config)],
    })
    const { result } = await app.run(
      `const { component, loader } = entry.Route.options
const split = typeof component.preload
await component.preload?.()
return [entry.text, split, loader()]`,
    )
    expect(result).toEqual([index, 'function', 'MARK_PAYLOAD'])
  })
})
