/**
 * The trace `onViolation` gets in an Rsbuild RSC build where one file is a
 * module of several layers: every step is a module of the reported module's
 * environment, walked through its own importers (SPEC J6.5).
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rejection, violationsOf } from '../../importProtection/start-apps'
import { rsbuildRscLinks } from '../../start-plugins'
import { documentRoot, routerModule } from './hosts'

/** A server component `ucServer.tsx` rendering `detail()` of `./${dep}` and a client box, and route `/uc` rendering it. */
function app(dep: string, call: string): Record<string, string> {
  return {
    'src/router.tsx': routerModule,
    'src/routes/__root.tsx': documentRoot,
    'src/utils/browser.client.ts': `export function clientLabel(): string {
  return 'client-only label'
}
`,
    'src/utils/ClientBox.tsx': `'use client'
export function ClientBox() {
  return <span data-testid="client-box">{'client-only label'}</span>
}
`,
    'src/utils/ucServer.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { ClientBox } from './ClientBox'
import { ${call} } from './${dep}'
function ServerPart() {
  return (
    <section>
      <i>{${call}()}</i>
      <ClientBox />
    </section>
  )
}
export const getUc = createServerFn({ method: 'GET' }).handler(async () =>
  renderServerComponent(<ServerPart />),
)
`,
    'src/routes/uc.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { ClientBox } from '../utils/ClientBox'
import { getUc } from '../utils/ucServer'
export const Route = createFileRoute('/uc')({
  loader: async () => ({ Server: await getUc() }),
  component: Uc,
})
function Uc() {
  const { Server } = Route.useLoaderData()
  return (
    <main>
      <ClientBox />
      {Server}
    </main>
  )
}
`,
    'src/utils/safe.ts': `export const detail = () => 'SAFE'\n`,
    'src/utils/actual.ts': `import { clientLabel } from './browser.client'
export const detail = () => clientLabel()
`,
    'src/entry.ts': `export {}\n`,
    'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
  }
}

/** Rspack's `EntryPlugin` adding `file` as entry `name` in `layer` to the server compiler. */
const entryIn = (file: string, layer: string) => ({
  apply(compiler: {
    context: string
    rspack: {
      EntryPlugin: new (
        context: string,
        entry: string,
        options: { name: string; layer: string },
      ) => { apply: (compiler: unknown) => void }
    }
  }) {
    new compiler.rspack.EntryPlugin(compiler.context, file, {
      name: 'independent',
      layer,
    }).apply(compiler)
  },
})

const build = (options: {
  files: Record<string, string>
  imports: Record<string, string>
  rules: Array<Record<string, unknown>>
  entry: ReturnType<typeof entryIn>
}) =>
  buildStart({
    bundler: 'rsbuild',
    files: options.files,
    entry: 'src/entry.ts',
    packageJson: {
      name: 'app',
      private: true,
      type: 'module',
      sideEffects: false,
      imports: { '#impl': options.imports },
    },
    symlinks: rsbuildRscLinks(),
    rsbuildConfig: {
      environments: {
        ssr: {
          tools: {
            rspack: (config: {
              module: { rules?: Array<unknown> }
              plugins?: Array<unknown>
            }) => {
              ;(config.module.rules ??= []).push(...options.rules)
              ;(config.plugins ??= []).push(options.entry)
            },
          },
        },
      },
    } as never,
    start: {
      rsc: { enabled: true },
      importProtection: { behavior: 'error', exclude: ['**/uc.tsx'] },
    } as never,
  })

/** The files of each `./browser.client` trace, consecutive repeats (split modules) merged. */
async function tracedFiles(
  built: Promise<unknown>,
): Promise<Array<Array<string>>> {
  const failed = await rejection(built as never)
  return violationsOf(failed)
    .filter((v) => v.specifier === './browser.client')
    .map((v) =>
      v.trace
        .map((step) => step.at.replace(/:.*/, ''))
        .filter((file, i, all) => all[i - 1] !== file),
    )
}

describe('Rsbuild RSC build, a file of several compile environments', () => {
  // decoy → Twin → safe in another layer; ucServer[rsc] → Twin[rsc] → actual
  const twinRule = {
    test: /Twin\.ts$/,
    issuerLayer: 'reports',
    resolve: { conditionNames: ['node', 'default'] },
  }
  test.each([
    [
      "a trace is the chain of the reported module's own environment",
      [{ test: /actual\.ts$/, layer: 'reports' }, twinRule],
      'reports',
    ],
    [
      // decoy is an RSC-layer entry whose import of Twin.ts resolves to the other layer's module
      "a trace does not go through an import of the file that another layer's module of it has",
      [
        {
          test: /Twin\.ts$/,
          issuer: /decoy\.ts$/,
          layer: 'reports',
          resolve: { conditionNames: ['node', 'default'] },
        },
        twinRule,
      ],
      'react-server-components',
    ],
  ])('%s', async (_, rules, layer) => {
    const traces = await tracedFiles(
      build({
        files: {
          ...app('Twin', 'read'),
          'src/utils/Twin.ts': `import { detail } from '#impl'
export const read = () => detail()
`,
          'src/utils/decoy.ts': `import { read } from './Twin'
;(globalThis as any).decoy = read()
`,
        },
        imports: {
          'react-server': './src/utils/actual.ts',
          default: './src/utils/safe.ts',
        },
        rules,
        entry: entryIn('./src/utils/decoy.ts', layer),
      }),
    )
    expect(traces).toHaveLength(1)
    expect(traces[0]).not.toContain('src/utils/decoy.ts')
    expect(traces[0]!.slice(-3)).toEqual([
      'src/utils/ucServer.tsx',
      'src/utils/Twin.ts',
      'src/utils/actual.ts',
    ])
  })

  // relay[independent] is an entry resolving `#impl` to safe; relay[rsc] resolves it to actual
  test("a file that is an entry of another environment is no entry of the reported module's", async () => {
    const traces = await tracedFiles(
      build({
        files: {
          ...app('relay', 'detail'),
          'src/utils/relay.ts': `import { detail } from '#impl'
export { detail }
;(globalThis as any).relayValue = detail()
`,
        },
        imports: {
          independent: './src/utils/safe.ts',
          default: './src/utils/actual.ts',
        },
        rules: [
          {
            test: /relay\.ts$/,
            issuerLayer: 'independent',
            resolve: { conditionNames: ['independent', '...'] },
          },
        ],
        entry: entryIn('./src/utils/relay.ts', 'independent'),
      }),
    )
    expect(traces).toHaveLength(1)
    expect(traces[0]![0]).not.toBe('src/utils/relay.ts')
    expect(traces[0]!.slice(-3)).toEqual([
      'src/utils/ucServer.tsx',
      'src/utils/relay.ts',
      'src/utils/actual.ts',
    ])
  })
})
