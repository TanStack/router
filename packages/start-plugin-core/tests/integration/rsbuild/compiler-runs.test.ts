// A program running an Rsbuild instance's compiler itself (`createCompiler()`,
// `run()`, maybe several times; no build hooks): each run builds and serves what
// a fresh build of the same files does.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildRscLinks } from '../../start-plugins'
import { rsbuildEntries } from '../route-css-cases'
import type { StartBuildOptions } from '../../build-harness'

const files = {
  ...rsbuildEntries,
  'src/routes/__root.tsx': documentRootFile,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { read } from '../feature'
const label = createIsomorphicFn()
  .server(() => String(read()))
  .client(() => 'MARK_CLIENT')
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>{label()}</main>
}
`,
  'src/private.client.ts': `export function denied() {
  return 'MARK_REAL'
}
`,
  'src/feature.ts': `import { denied } from './private.client'
export function read() {
  return denied()
}
`,
}

/** `feature.ts` reading the denied file through a context, which import protection does not check. */
const featureThroughContext = `const files = import.meta.webpackContext('./', {
  recursive: false,
  regExp: /^\\.\\/private\\.client\\.ts$/,
})
export function read() {
  return 'CONTEXT ' + String(files('./private.client.ts').denied())
}
`

async function page(url: string): Promise<{ status: number; main?: string }> {
  const response = await fetch(url)
  const html = await response.text()
  return {
    status: response.status,
    main: /<main[^>]*>(.*?)<\/main>/s.exec(html)?.[1],
  }
}

const rscEnabled = { rsc: { enabled: true } }

test('a build through the compiler serves its pages', async () => {
  const built = await buildStart({
    bundler: 'rsbuild',
    rsbuildCompiler: true,
    files,
    start: { importProtection: { enabled: false } },
  })
  const { url } = await built.preview()
  expect(await page(url)).toEqual({ status: 200, main: 'MARK_REAL' })
})

describe.each([
  { name: 'without RSC', rsc: false },
  { name: 'with RSC', rsc: true },
])('$name', ({ rsc }) => {
  const appOptions = (appFiles = files): StartBuildOptions => ({
    bundler: 'rsbuild',
    files: appFiles,
    ...(rsc && { symlinks: rsbuildRscLinks() }),
    start: {
      ...(rsc && rscEnabled),
      importProtection: {
        behavior: 'mock',
        allowImport: (info) =>
          info.importer.endsWith('/feature.ts') &&
          info.specifier === './private.client',
      },
    },
  })

  test('a second run of the compiler, after the edit removing the one allowed import, builds as a fresh build of the edited files', async () => {
    const first = await buildStart({
      ...appOptions(),
      rsbuildCompiler: true,
      samePlugins: true,
    })
    expect(first.ssr.where('MARK_REAL')).not.toBe('nowhere')
    const second = await first.rebuild({
      'src/feature.ts': featureThroughContext,
    })
    const fresh = await buildStart(
      appOptions({ ...files, 'src/feature.ts': featureThroughContext }),
    )
    const expected = await page((await fresh.preview()).url)
    expect(expected).toEqual({
      status: 200,
      main: 'CONTEXT [import-protection mock]',
    })
    expect(await page((await second.preview()).url)).toEqual(expected)
  })
})

test('a second run of the compiler compiles an import of a module edited since as a fresh build does', async () => {
  const appFiles = {
    ...rsbuildEntries,
    'src/routes/__root.tsx': documentRootFile,
    'src/only.ts': `export const only = <T,>(fn: T) => fn\n`,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { only } from '../only'
const secret = only(() => 'MARK_SECRET')
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>{String(secret)}</main>
}
`,
  }
  const first = await buildStart({
    bundler: 'rsbuild',
    rsbuildCompiler: true,
    samePlugins: true,
    files: appFiles,
  })
  expect(first.client.where('MARK_SECRET')).not.toBe('nowhere')
  const second = await first.rebuild({
    'src/only.ts': `export { createServerOnlyFn as only } from '@tanstack/react-start'\n`,
  })
  expect(second.client.where('MARK_SECRET')).toBe('nowhere')
  expect(second.ssr.where('MARK_SECRET')).not.toBe('nowhere')
})

test('a second run of the compiler generates the routes added since', async () => {
  let generations = 0
  const first = await buildStart({
    bundler: 'rsbuild',
    rsbuildCompiler: true,
    samePlugins: true,
    files: {
      ...rsbuildEntries,
      'src/routes/__root.tsx': documentRootFile,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => <main>MARK_INDEX</main>,
})
`,
    },
    start: {
      router: {
        plugins: [
          {
            name: 'test:generations',
            onRouteTreeChanged: () => {
              generations++
            },
          },
        ],
      },
    },
  })
  expect(generations).toBe(1)
  generations = 0
  const second = await first.rebuild({
    'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({
  component: () => <main>MARK_ABOUT</main>,
})
`,
  })
  expect(generations).toBe(1)
  const tree = await readFile(
    path.join(second.root, 'src/routeTree.gen.ts'),
    'utf8',
  )
  expect(tree).toContain(`path: '/about'`)
})
