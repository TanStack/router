import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { deploymentRenderBuiltUrlPlugin } from '../src/vite/deployment-render-built-url'
import type { Rolldown } from 'vite'

const deploymentQuery = 'dpl=dpl_123'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'start-render-built-url-'))
  await Promise.all([
    writeFile(
      path.join(root, 'entry.js'),
      `import { shared } from './shared.js'
import logo from './logo.svg'
console.log(shared, logo, import('./lazy.js'))
`,
    ),
    writeFile(path.join(root, 'shared.js'), `export const shared = 'shared'\n`),
    writeFile(
      path.join(root, 'lazy-dep.js'),
      `export const lazyDep = 'lazy-dep'\n`,
    ),
    writeFile(
      path.join(root, 'lazy.js'),
      `import { shared } from './shared.js'\nimport { lazyDep } from './lazy-dep.js'\nconsole.log('lazy', shared, lazyDep)\n`,
    ),
    writeFile(
      path.join(root, 'logo.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
    ),
  ])
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function buildCode(opts: {
  ssr?: boolean
  query?: string
  experimentalRenderBuiltUrl?: boolean
  disableSubresourceCarrier?: () => void
}) {
  const query = 'query' in opts ? opts.query : deploymentQuery
  const entry = path.join(root, 'entry.js')
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      deploymentRenderBuiltUrlPlugin({
        getSubresourceCarrier: () =>
          query === undefined ? undefined : { type: 'query', query },
        disableSubresourceCarrier: opts.disableSubresourceCarrier ?? (() => {}),
      }),
    ],
    experimental: opts.experimentalRenderBuiltUrl
      ? { renderBuiltUrl: (filename) => `/${filename}` }
      : undefined,
    build: {
      write: false,
      ssr: opts.ssr ? entry : undefined,
      assetsInlineLimit: 0,
      // Keep shared.js its own chunk, so the entry imports it.
      rolldownOptions: {
        input: entry,
        output: {
          codeSplitting: {
            groups: [
              { name: 'shared', test: /shared\.js/ },
              { name: 'lazy-dep', test: /lazy-dep\.js/ },
            ],
          },
        },
      },
    },
  })
  const outputs = (
    Array.isArray(result) ? result : [result]
  ) as Array<Rolldown.RolldownOutput>
  return outputs
    .flatMap((output) => output.output)
    .filter((file) => file.type === 'chunk')
    .map((chunk) => chunk.code)
    .join('\n')
}

describe('deploymentRenderBuiltUrlPlugin', () => {
  test('tags assets, chunk imports and their preloads in the client build', async () => {
    const code = await buildCode({})

    expect(code).toMatch(/assets\/logo-[\w-]+\.svg\?dpl=dpl_123/)
    expect(code).toMatch(/from\s*["'`]\.\/shared-[\w-]+\.js\?dpl=dpl_123["'`]/)
    expect(code).toMatch(/import\(["'`]\.\/lazy-[\w-]+\.js\?dpl=dpl_123["'`]\)/)
    // module preloads of the dynamic import
    expect(code).toMatch(/["'`]\/assets\/lazy-[\w-]+\.js\?dpl=dpl_123["'`]/)
    expect(code).toMatch(/["'`]\/assets\/lazy-dep-[\w-]+\.js\?dpl=dpl_123["'`]/)
  })

  test('tags assets but not chunk imports in the server build', async () => {
    const code = await buildCode({ ssr: true })

    expect(code).toMatch(/assets\/logo-[\w-]+\.svg\?dpl=dpl_123/)
    expect(code).not.toMatch(/\.js\?dpl=/)
  })

  test('leaves urls unchanged without a deployment query', async () => {
    const code = await buildCode({ query: undefined })

    expect(code).not.toContain('dpl=')
  })

  test('spells the query like the start manifest', async () => {
    const query = 'dpl=dpl+123%2F%26'
    const code = await buildCode({ query })

    expect(code).toContain(`.js?${query}`)
  })

  test('warns and disables the carrier when experimental.renderBuiltUrl is set', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const disableSubresourceCarrier = vi.fn()
    try {
      const code = await buildCode({
        experimentalRenderBuiltUrl: true,
        disableSubresourceCarrier,
      })

      expect(code).not.toContain('dpl=')
      expect(warn).toHaveBeenCalledWith(
        '[deployment-metadata]',
        expect.stringContaining('experimental.renderBuiltUrl is configured'),
      )
      expect(disableSubresourceCarrier).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})
