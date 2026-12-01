/**
 * A server component's import of a denied `'use client'` file
 * (`ClientBox.client.tsx`) in Vite and Rsbuild builds with RSC is an `rsc`
 * import like any other (SPEC J6.1, J6.3): `allowImport` is asked once with
 * its position, its answer is what SSR gets, and a denial is reported there.
 */
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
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
  test("the route and the server component import a denied 'use client' file, allowImport allows both: each is asked once, the page renders", async () => {
    const asked: Array<Asked> = []
    expect(
      await labels(bundler, clientBoxApp(true), {
        allowImport: (info: Asked) => {
          asked.push(info)
          return true
        },
      }),
    ).toEqual(['client-only label', 'client-only label'])
    expect(imports(asked)).toEqual([
      'rsc src/utils/ucServer.tsx ./ClientBox.client 3:27',
      'ssr src/routes/uc.tsx ../utils/ClientBox.client 2:27',
    ])
  })

  test("allowImport allows the route's import only: the build fails at the server component's import", async () => {
    const failed = await labels(bundler, clientBoxApp(true), {
      allowImport: (info: Asked) => info.importer.endsWith('/uc.tsx'),
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expectDiagnostic(failed, {
      severity: 'error',
      file: 'src/utils/ucServer.tsx',
      position: { line: 3, column: 27 },
    })
  })

  test('the server component alone imports it, allowImport allows it: its import is asked about, the page renders', async () => {
    const asked: Array<Asked> = []
    expect(
      await labels(bundler, clientBoxApp(false), {
        allowImport: (info: Asked) => {
          asked.push(info)
          return true
        },
      }),
    ).toEqual(['client-only label'])
    expect(imports(asked)).toEqual([
      'rsc src/utils/ucServer.tsx ./ClientBox.client 3:27',
    ])
  })

  // each import statement has its own answer: the denied one fails the build
  test.for([
    { order: 'allowed first', deniedFirst: false, line: 4 },
    { order: 'denied first', deniedFirst: true, line: 3 },
  ])(
    'the server component imports it twice, allowImport allows one spelling ($order): the build fails at the denied import',
    async ({ deniedFirst, line }) => {
      const allowed = `import { ClientBox } from './ClientBox.client'`
      const denied = `import { ClientBox as Another } from './ClientBox.client.tsx'`
      const files = clientBoxApp(false)
      files['src/utils/ucServer.tsx'] = files[
        'src/utils/ucServer.tsx'
      ]!.replace(
        `${allowed}\n`,
        `${deniedFirst ? `${denied}\n${allowed}` : `${allowed}\n${denied}`}\n`,
      ).replace('<ClientBox />', '<ClientBox />\n      <Another />')
      const failed = await labels(bundler, files, {
        allowImport: (info: Asked) => !info.specifier.endsWith('.tsx'),
      }).then(
        () => null,
        (error: unknown) => error,
      )
      expect(failed).toBeInstanceOf(Error)
      expectDiagnostic(failed, {
        severity: 'error',
        file: 'src/utils/ucServer.tsx',
        position: { line, column: 38 },
      })
    },
  )

  // Row G (ip-design v3 §107): a grant of the file itself opens no import of it.
  test("allowImport allows only the file itself: the build fails at the server component's import, the one asked about", async () => {
    const asked: Array<Asked> = []
    const failed = await labels(bundler, clientBoxApp(false), {
      allowImport: (info: Asked) => {
        asked.push(info)
        return info.importer.endsWith('/ClientBox.client.tsx')
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(failed).toBeInstanceOf(Error)
    expectDiagnostic(failed, {
      severity: 'error',
      file: 'src/utils/ucServer.tsx',
      position: { line: 3, column: 27 },
    })
    expect(imports(asked)).toEqual([
      'rsc src/utils/ucServer.tsx ./ClientBox.client 3:27',
    ])
  })

  test('an exempt server component alone imports it: the page renders, nothing is reported', async () => {
    const reported: Array<unknown> = []
    expect(
      await labels(bundler, clientBoxApp(false), {
        exclude: ['**/ucServer.tsx'],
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
      '$layout: the build fails, reporting the import of the server component that renders it',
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
        expect(
          [
            ...new Set(
              reported.map(
                (r) => `${r.env} ${r.importer.split('/').pop()} ${r.specifier}`,
              ),
            ),
          ].sort(),
        ).toEqual(['rsc ServerChart.tsx ./Comp.client'])
      },
    )
  },
)
