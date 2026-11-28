/**
 * An app under a directory whose name holds `#`, `%`, `'`, `!`, spaces or
 * non-ASCII is code-split like any other (SPEC §2.1, J2.15, G1).
 */
import { expect, test } from 'vitest'
import { build, head, rootRoute, ssrRenderEntry } from '../build-harness'

type BundlerName = 'vite' | 'rspack' | 'webpack'

const route = `${head}function Page() {
  return <p>{'MARK_COMPONENT ' + typeof Route}</p>
}
export const Route = createFileRoute('/')({
  loader: () => 'MARK_LOADER',
  component: Page,
})
`

async function buildUnder(bundler: BundlerName, prefix: string) {
  const app = await build({
    bundler,
    env: 'ssr',
    minify: false,
    prefix,
    files: {
      'routes/__root.tsx': rootRoute,
      'routes/index.tsx': route,
      'entry.ts': ssrRenderEntry,
    },
    // (an absolute entry with a `!` reads as loader syntax)
    configure:
      bundler === 'vite'
        ? undefined
        : (options) => {
            options.entry = { entry: './entry.ts' }
          },
  })
  const run = await app.run(
    `return [await entry.render(entry.Route.options.component), await entry.Route.options.loader({})]`,
  )
  return {
    root: app.root,
    component: app.where('MARK_COMPONENT'),
    rendered: run.result,
  }
}

const all = ['vite', 'rspack', 'webpack'] as const
const directories: Array<{
  name: string
  prefix: string
  bundlers?: ReadonlyArray<BundlerName>
}> = [
  { name: 'a # (C#, project #2)', prefix: '.project-path-C# project #2-' },
  { name: 'a %', prefix: '.project-path-100%-' },
  // (#7754)
  { name: "a '", prefix: ".project-path-it's-" },
  {
    name: 'spaces, parentheses and non-ASCII',
    prefix: '.project-path-café 日本語 (2)+-',
  },
  // (webpack's configuration schema refuses a `!` in `context`)
  {
    name: 'a !',
    prefix: '.project-path-my!app-',
    bundlers: ['vite', 'rspack'],
  },
]

test.each(
  directories.flatMap(({ name, prefix, bundlers = all }) =>
    bundlers.map((bundler) => ({
      name,
      prefix,
      bundler,
    })),
  ),
)(
  'an app under a directory with $name is code-split and renders ($bundler)',
  async ({ prefix, bundler }) => {
    const result = await buildUnder(bundler, prefix)
    expect(result.root).toContain(prefix.slice(1, -1))
    expect(result).toMatchObject({
      component: 'lazy',
      rendered: ['<p>MARK_COMPONENT object</p>', 'MARK_LOADER'],
    })
  },
)
