/**
 * Rsbuild client chunks named with a query (`[name].js?v=[contenthash]`):
 * Rspack writes `name.js` and serves it under the full name. The server fns
 * the client's lazy chunk calls answer over HTTP, and a split route's
 * document links its stylesheet. So do those of a chunk named without a
 * JavaScript extension (`[id].bundle`), and a stylesheet named without a CSS
 * one (`[name].style`).
 */
import { expect, test } from 'vitest'
import { callByIdExports, callByIdPrelude } from '../build-harness'
import { buildStart } from '../build-start'
import {
  pageEntries,
  rootDocument,
  routerFile,
  serveStartBuild,
  startPageEntries,
} from './start-compose-app'

const clientChunks = (chunkFilename: string) => ({
  environments: {
    client: { tools: { rspack: { output: { chunkFilename } } } },
  },
})

const rsbuildConfig = clientChunks('[name].js?v=[contenthash:8]')

test.each(['[name].js?v=[contenthash:8]', '[id].bundle'])(
  'SSR (%s): a server fn with a custom id that only a lazily loaded client chunk calls answers over HTTP',
  async (chunkFilename) => {
    const { ssr } = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: clientChunks(chunkFilename),
      start: {
        serverFns: {
          generateFunctionId: ({ functionName }: { functionName: string }) =>
            functionName.startsWith('lazyFn_') ? 'lazy-fn' : undefined,
        },
      },
      files: {
        'fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const lazyFn = createServerFn().handler(async () => 'lazy fn')
`,
        'lazy.ts': `import { lazyFn } from './fns'
export const callLazy = () => lazyFn()
`,
        'client-entry.ts': `export const load = () => import('./lazy').then((m) => typeof m.callLazy)
`,
        'ssr-entry.ts': callByIdExports,
      },
      entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
    })
    const { result } = await ssr.run(
      `${callByIdPrelude}try { return await callById('lazy-fn') } catch (error) { return String(error) }`,
    )
    expect(result).toBe('lazy fn')
  },
)

test.for([
  { names: 'chunks named with a query', rsbuildConfig },
  {
    names: 'stylesheets named [name].style',
    rsbuildConfig: { output: { filename: { css: '[name].style' } } },
  },
])(
  'served ($names): the document of a split route links its stylesheet, and preloads no stylesheet as a module',
  async ({ rsbuildConfig }) => {
    const build = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig,
      files: {
        ...startPageEntries,
        'src/routes/__root.tsx': rootDocument(['/alpha']),
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_HOME</p> })
`,
        'src/routes/alpha.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Page } from '../Page'
export const Route = createFileRoute('/alpha')({ component: Page })
`,
        'src/Page.tsx': `import './page.css'
export const Page = () => <p className="alpha">MARK_ALPHA</p>
`,
        'src/page.css': `.alpha { color: rgb(1, 2, 3); }\n`,
        'src/router.ts': routerFile,
        ...pageEntries,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    const served = await serveStartBuild(build)
    const html = await (await served.fetch('/alpha')).text()
    expect(html).toContain('MARK_ALPHA')
    const stylesheets = [
      ...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g),
    ].flatMap(([tag]) => /href="([^"]+)"/.exec(tag)?.[1] ?? [])
    const texts = await Promise.all(
      stylesheets.map(async (href) => (await served.fetch(href)).text()),
    )
    expect(texts.some((text) => /rgb\(1,\s*2,\s*3\)|#010203/.test(text))).toBe(
      true,
    )
    const preloads = [
      ...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*>/g),
    ].flatMap(([tag]) => /href="([^"]+)"/.exec(tag)?.[1] ?? [])
    expect(
      preloads.filter((href) => /\.(?:css|style)(?:\?|$)/.test(href)),
    ).toEqual([])
  },
)
