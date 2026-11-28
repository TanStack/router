/**
 * A split option assigning a module `let` another split option reads: both
 * see one binding, and the page shows what the unsplit route shows (main
 * fails these builds: the writing chunk assigns an import).
 */
import { describe, expect, test } from 'vitest'
import { build, clientMountEntry, head, routeApp } from '../build-harness'

type Grouping = Array<Array<'loader' | 'component'>>

const groupings: Array<[string, { plugin?: Grouping; inFile?: string }]> = [
  ['the plugin option', { plugin: [['loader'], ['component']] }],
  [
    "the route's `codeSplitGroupings`",
    { inFile: `  codeSplitGroupings: [['component'], ['loader']],\n` },
  ],
]

const route = (options: string, inFile = '') =>
  `${head}let count = 0
export const Route = createFileRoute('/')({
${options}
${inFile}})
`

async function run(
  bundler: 'vite' | 'rspack',
  code: string,
  plugin: Grouping | undefined,
  order: 'loader-first' | 'component-first',
) {
  const app = await build({
    bundler,
    env: 'client',
    minify: false,
    ...(plugin && {
      pluginOptions: { codeSplittingOptions: { defaultBehavior: plugin } },
    }),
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

describe.each(['vite', 'rspack'] as const)('a %s build', (bundler) => {
  describe.each(groupings)('grouped by %s', (_, { plugin, inFile }) => {
    test.each([
      {
        name: 'shows the count a split loader updates in the split component',
        options: `  loader: () => 'data ' + count++,
  component: () => <p>MARK_PAGE c{count}</p>,`,
        order: 'loader-first',
        data: 'data 0',
      },
      {
        name: 'returns from a split loader the count the split component updates',
        options: `  loader: () => 'data ' + count,
  component: () => {
    count++
    return <p>MARK_PAGE c{count}</p>
  },`,
        order: 'component-first',
        data: 'data 1',
      },
      {
        name: "shows the count an object loader's split handler updates in the split component",
        options: `  loader: { handler: () => 'data ' + count++, staleReloadMode: 'blocking' },
  component: () => <p>MARK_PAGE c{count}</p>,`,
        order: 'loader-first',
        data: 'data 0',
      },
    ] as const)('$name', async ({ options, order, data }) => {
      expect(await run(bundler, route(options, inFile), plugin, order)).toEqual(
        { data, text: 'MARK_PAGE c1' },
      )
    })
  })
})
