/**
 * A server component's import of a denied `'use client'` file
 * (`ClientBox.client.tsx`) in Vite and Rsbuild builds with RSC: the bundler
 * brings the file to SSR by an import the compiler does not read, so SSR
 * judges the file by itself (SPEC J6.1, J6.6): its mock, reported as the
 * file's own violation; `allowImport` and exemptions do not open it,
 * `excludeFiles` does.
 */
import { describe, expect, test } from 'vitest'
import { serveRscBuild } from './rsc-serial'
import { clientBoxApp } from './rsc-use-client-app'

interface Asked {
  env: string
  importer: string
  specifier: string
  importerLoc?: { line: number; column: number }
}

/** Each `allowImport` call (`env`, importer, `specifier`, `line:column`), sorted. */
const imports = (asked: Array<Asked>) =>
  asked
    .map(
      (a) =>
        `${a.env} ${a.importer.replace(/.*\/\.rsc-[^/]*\//, '')} ${a.specifier}${a.importerLoc ? ` ${a.importerLoc.line}:${a.importerLoc.column}` : ''}`,
    )
    .sort()

/** Each reported environment and importer file, sorted. */
const reporters = (reported: Array<Asked>) =>
  [
    ...new Set(reported.map((r) => `${r.env} ${r.importer.split('/').pop()}`)),
  ].sort()

const hosts = [
  { host: 'Vite', bundler: 'vite' },
  { host: 'Rsbuild', bundler: 'rsbuild' },
] as const

async function labels(
  bundler: 'vite' | 'rsbuild',
  files: Record<string, string>,
  importProtection: Record<string, unknown>,
): Promise<Array<string>> {
  const server = await serveRscBuild({
    bundler,
    files,
    start: { importProtection: { behavior: 'error', ...importProtection } },
  })
  const html = await (await fetch(new URL('/uc', server.url))).text()
  return [...html.matchAll(/data-testid="client-box">([^<]*)</g)].map(
    (m) => m[1]!,
  )
}

describe.each(hosts)('$host build with RSC', ({ bundler }) => {
  test("the route and the server component import a denied 'use client' file, allowImport allows every import: only the route's import is asked about, and the build fails at the file SSR renders as its mock", async () => {
    const asked: Array<Asked> = []
    const reported: Array<Asked> = []
    const failed = await labels(bundler, clientBoxApp(true), {
      allowImport: (info: Asked) => {
        asked.push(info)
        return true
      },
      onViolation: (info: Asked) => {
        reported.push(info)
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expect(imports(asked)).toEqual([
      'ssr src/routes/uc.tsx ../utils/ClientBox.client 2:27',
    ])
    expect(reporters(reported)).toEqual(['ssr ClientBox.client.tsx'])
  })

  test('the server component alone imports it, allowImport allows every import: nothing is asked, the build fails at the file', async () => {
    const asked: Array<Asked> = []
    const reported: Array<Asked> = []
    const failed = await labels(bundler, clientBoxApp(false), {
      allowImport: (info: Asked) => {
        asked.push(info)
        return true
      },
      onViolation: (info: Asked) => {
        reported.push(info)
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expect(asked).toEqual([])
    expect(reporters(reported)).toEqual(['ssr ClientBox.client.tsx'])
  })

  test("a server rule names the server component's import and allowImport allows it: the import is asked about, SSR still judges the file itself and the build fails at it", async () => {
    const asked: Array<Asked> = []
    const reported: Array<Asked> = []
    const failed = await labels(bundler, clientBoxApp(false), {
      server: { specifiers: [/ClientBox\.client$/] },
      allowImport: (info: Asked) => {
        asked.push(info)
        return true
      },
      onViolation: (info: Asked) => {
        reported.push(info)
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expect(imports(asked)).toEqual([
      'rsc src/utils/ucServer.tsx ./ClientBox.client 3:27',
    ])
    expect(reporters(reported)).toEqual(['ssr ClientBox.client.tsx'])
  })

  test('an exempt server component alone imports it: SSR renders its mock, the build fails at the file', async () => {
    const reported: Array<Asked> = []
    const failed = await labels(bundler, clientBoxApp(false), {
      exclude: ['**/ucServer.tsx'],
      onViolation: (info: Asked) => {
        reported.push(info)
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expect(reporters(reported)).toEqual(['ssr ClientBox.client.tsx'])
  })

  test('excludeFiles opens the file: the page renders, nothing is reported', async () => {
    const reported: Array<unknown> = []
    expect(
      await labels(bundler, clientBoxApp(false), {
        server: {
          excludeFiles: ['**/node_modules/**', '**/ClientBox.client.tsx'],
        },
        onViolation: (info: unknown) => {
          reported.push(info)
        },
      }),
    ).toEqual(['client-only label'])
    expect(reported).toEqual([])
  })
})

const comp = `'use client'
export function Comp() {
  return <button data-testid="comp">comp</button>
}
`

const nestedRoute = (name: string): Record<string, string> => ({
  [`src/${name}/page.tsx`]: `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ServerChart } from '../n/ServerChart'
export const get = createServerFn().handler(() =>
  renderServerComponent(<div>SERVER_ROOT <ServerChart /></div>),
)
`,
  [`src/routes/${name}.tsx`]: `import { createFileRoute } from '@tanstack/react-router'
import { get } from '../${name}/page'
export const Route = createFileRoute('/${name}')({
  loader: async () => ({ tree: await get() }),
  component: Page,
})
function Page() {
  return <main>{Route.useLoaderData().tree}</main>
}
`,
})

describe.each(hosts)(
  '$host build with RSC, a denied file a nested server component renders',
  ({ bundler }) => {
    test.for([
      { layout: "not its chunk's entry", routes: ['n'] },
      { layout: 'in a chunk two server fns share', routes: ['n', 'm'] },
    ])(
      '$layout: the build fails, reporting the file SSR renders as its mock',
      async ({ routes }) => {
        const reported: Array<Asked> = []
        const failed = await serveRscBuild({
          bundler,
          files: {
            'src/n/Comp.client.tsx': comp,
            'src/n/ServerChart.tsx': `import { Comp } from './Comp.client'
export function ServerChart() {
  return <section>NESTED <Comp /></section>
}
`,
            ...Object.assign({}, ...routes.map(nestedRoute)),
          },
          start: {
            importProtection: {
              behavior: 'error',
              onViolation: (info: Asked) => {
                reported.push(info)
              },
            },
          },
        }).then(
          () => null,
          (error: unknown) => error,
        )
        expect(failed).toBeInstanceOf(Error)
        expect(reporters(reported)).toEqual(['ssr Comp.client.tsx'])
      },
    )
  },
)
