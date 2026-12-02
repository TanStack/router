/**
 * A split option assigning a module `let` another split option reads: both
 * see one binding, and the page shows what the unsplit route shows (main
 * fails these builds: the writing chunk assigns an import).
 */
import { describe, expect, test } from 'vitest'
import { build, clientMountEntry, head, routeApp } from '../build-harness'

const route = (options: string) =>
  `${head}let count = 0
export const Route = createFileRoute('/')({
${options}
})
`

async function run(code: string, order: 'loader-first' | 'component-first') {
  const app = await build({
    bundler: 'vite',
    env: 'client',
    minify: false,
    pluginOptions: {
      codeSplittingOptions: { defaultBehavior: [['loader'], ['component']] },
    },
    files: routeApp(code, {
      env: 'client',
      files: { 'entry.ts': clientMountEntry },
    }),
  })
  try {
    const loader = `const l = entry.Route.options.loader
const load = typeof l === 'function' ? l : l.handler`
    const { result, html } = await app.run(
      order === 'loader-first'
        ? `${loader}
const data = await load({})
await entry.mount(entry.Route.options.component)
return data`
        : `${loader}
await entry.mount(entry.Route.options.component)
return await load({})`,
    )
    return { data: result, text: (html as string).replace(/<[^>]*>/g, '') }
  } finally {
    await app.dispose()
  }
}

// Which module assigns the binding is the compiler's rule: one bundler, one grouping source.
describe('a vite build', () => {
  describe('grouped by the plugin option', () => {
    test.each([
      [
        'shows the count a split loader updates in the split component',
        `  loader: () => 'data ' + count++,
  component: () => <p>MARK_PAGE c{count}</p>,`,
        'loader-first',
        'data 0',
      ],
      [
        'returns from a split loader the count the split component updates',
        `  loader: () => 'data ' + count,
  component: () => {
    count++
    return <p>MARK_PAGE c{count}</p>
  },`,
        'component-first',
        'data 1',
      ],
      [
        "shows the count an object loader's split handler updates in the split component",
        `  loader: { handler: () => 'data ' + count++, staleReloadMode: 'blocking' },
  component: () => <p>MARK_PAGE c{count}</p>,`,
        'loader-first',
        'data 0',
      ],
    ] as const)('%s', async (_, options, order, data) => {
      expect(await run(route(options), order)).toEqual({
        data,
        text: 'MARK_PAGE c1',
      })
    })
  })
})
