// Rsbuild dev in an app whose CSS tooling (Tailwind's PostCSS plugin) watches
// `src` as a whole: an edit builds what it changes, and a created file still
// reaches the modules it shadows.
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../../test-page'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { rootDocument, routerFile } from '../start-compose-app'
import { pageApp } from '../importProtection/hosts'
import { startServerEntryFiles } from '../../dev-server'
import type { RsbuildPlugin, Rspack } from '@rsbuild/core'

const watchSourceDirectory: RsbuildPlugin = {
  name: 'watch-source-directory',
  setup(api) {
    const src = path.join(api.context.rootPath, 'src')
    api.modifyRspackConfig((config) => {
      config.plugins.push({
        apply(compiler: Rspack.Compiler) {
          compiler.hooks.thisCompilation.tap(
            'watch-source-directory',
            (compilation) => {
              compilation.contextDependencies.add(src)
            },
          )
        },
      })
    })
  },
}

const appFiles = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': pageApp['harness/client-entry.ts'],
  'src/router.ts': routerFile,
  'src/routes/__root.tsx': rootDocument(),
}

const greetModule = (version: string) =>
  `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_HANDLER_${version}')
`

const indexRoute = (
  label: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { greet } from '../greet.functions'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  const [called, setCalled] = useState('')
  const [count, setCount] = useState(0)
  return (
    <main>
      <p data-testid="label">${label}</p>
      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => greet().then(setCalled)}>call</button>
      <button data-testid="count" onClick={() => setCount(count + 1)}>count {count}</button>
    </main>
  )
}
`

describe('Rsbuild dev with HMR: an app that watches its source directory', () => {
  test('a route component edit applies in place and builds no module of a package, and a server fn edit reaches the next call', async () => {
    const server = await startRsbuildStartDevServer({
      hmr: true,
      browser: true,
      config: {
        tools: { htmlPlugin: false },
        plugins: [watchSourceDirectory],
      },
      files: {
        ...appFiles,
        'src/greet.functions.ts': greetModule('V1'),
        'src/routes/index.tsx': indexRoute('MARK_LABEL_V1'),
      },
    })
    expect(server.errors).toEqual([])
    const page = await openTestPage(server.url!)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await page.page.locator('[data-testid=count]').click()
    await page.waitForText('count 1', { selector: '[data-testid=count]' })

    await server.edit({ 'src/routes/index.tsx': indexRoute('MARK_LABEL_V2') })
    expect(server.errors).toEqual([])
    await page.waitForText('MARK_LABEL_V2', {
      selector: '[data-testid=label]',
    })
    // In place: the page kept its state
    await page.waitForText('count 1', { selector: '[data-testid=count]' })
    expect(server.rebuilt.filter((file) => !file.startsWith('src/'))).toEqual(
      [],
    )

    await server.edit({ 'src/greet.functions.ts': greetModule('V2') })
    expect(server.errors).toEqual([])
    await page.page.locator('[data-testid=call]').click()
    await page.waitForText('called MARK_HANDLER_V2', {
      selector: '[data-testid=called]',
    })
    expect(page.loads()).toBe(1)
    expect(page.errors).toEqual([])
  })

  test('a created file that shadows a resolution compiles the importer again', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      config: { plugins: [watchSourceDirectory] },
      files: {
        'src/lib/index.ts': `export const base = {
  handler: (fn: () => Promise<string>) => fn,
}
`,
        'src/a.ts': `import { base } from './lib'
export const a = base.handler(async () => 'MARK_A')
`,
        'src/entry.ts': `import { a } from './a'\nconsole.log(a)\n`,
      },
    })
    const client = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(server.errors).toEqual([])
    expect(await client()).toContain('MARK_A')
    await server.edit({
      'src/lib.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
    })
    expect(server.errors).toEqual([])
    expect(await client()).not.toContain('MARK_A')
  })
})
