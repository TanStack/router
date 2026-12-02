/**
 * The input shapes of the Start compiler's dev-server rows
 * (../compiler-inputs.ts) in Vite and Rsbuild production builds (SPEC J4.5,
 * G13): each row builds, its server-only modules stay out of the client
 * (J4.12), its server fn calls the server by URL (J4.1) and runs by id there
 * (J4.2, J4.3), and its other exports do what the dev rows expect (J4.9,
 * J4.10).
 */
import { afterAll, describe, expect, test } from 'vitest'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAfterAll } from '../file-end'
import {
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import {
  aliasedClientOnlyFiles,
  compiledLibraries,
  cycleModule,
  deeperChainModule,
  exportStarModule,
  exportStarRows,
  factoryBuilderModule,
  factoryDb,
  factoryEdits,
  factoryRows,
  forms,
  handlerFiles,
  handlerModule,
  handlerRows,
  libraryChainRows,
  libraryPackages,
  moduleFiles,
  moduleImports,
  queryDistinctModule,
  reexportCycles,
  serverFnConstruct,
  virtualFactories,
} from '../compiler-inputs'
import { throwsError } from '../diagnostics'
import type { StartBuild, StartBundler } from '../build-harness'

interface Row {
  name: string
  files: Record<string, string>
  serverFns?: Record<string, unknown>
  reads?: Record<string, { client?: unknown; ssr?: unknown }>
  absent?: { client?: Array<string>; ssr?: Array<string> }
  bundlers?: Array<StartBundler>
  exposed?: Array<string>
}

const libraries = Object.fromEntries(
  compiledLibraries.map((name) => [name, '*']),
)

// Recognition rows run on Vite (the compiler reads them the same on any
// host), each family keeping one Rsbuild canary; rows resolved through the
// host (`export *` chains, packages, aliases) run on both.
const onVite = (canary: boolean): Pick<Row, 'bundlers'> =>
  canary ? {} : { bundlers: ['vite'] }

const rows: Array<Row> = [
  ...factoryRows
    .filter(
      (row, index) =>
        factoryRows.findIndex((other) => other.name === row.name) === index,
    )
    .map(
      (row): Row => ({
        name: row.name,
        files: { ...row.files, ...factoryDb, 'module.tsx': row.code },
        serverFns: row.serverFns > 0 ? { fn: 'x' } : {},
        reads: row.code.includes('export const iso')
          ? { 'shape.iso()': { client: 'client', ssr: 'w' } }
          : {},
        ...onVite(
          row.name ===
            'a namespace import of a module re-exporting the factories',
        ),
      }),
    ),
  {
    name: 'an aliased re-export of createClientOnlyFn next to createServerOnlyFn',
    files: aliasedClientOnlyFiles,
    reads: {
      'shape.serverValue()': { ssr: 'secret' },
      'shape.clientValue()': { ssr: throwsError },
    },
  },
  ...exportStarRows.map(
    (row): Row => ({
      name: `an export * chain with ${row.name}`,
      files: { ...row.files, ...factoryDb, 'module.tsx': exportStarModule },
      serverFns: { fn: 'x' },
      reads: {
        'shape.serverOnly()': {
          client: row.resolvesServerOnlyFn ? throwsError : 'server-only-marker',
        },
      },
    }),
  ),
  {
    name: 'a package re-exporting the factories of @tanstack/start-client-core',
    files: {
      'module.tsx': `export { getThemeData, initClientFeature } from '@third-party/lib'\n`,
    },
    reads: Object.fromEntries(
      ['createIsomorphicFn', 'createClientOnlyFn'].map((fn) => [
        fn === 'createIsomorphicFn'
          ? 'shape.getThemeData()'
          : 'shape.initClientFeature()',
        Object.fromEntries(
          libraryChainRows
            .filter((row) => row.fn === fn)
            .map((row) => [row.env === 'client' ? 'client' : 'ssr', row.value]),
        ),
      ]),
    ),
    absent: {
      client: libraryChainRows
        .filter((row) => row.env === 'client' && row.absent)
        .map((row) => row.absent!),
      ssr: libraryChainRows
        .filter((row) => row.env === 'server' && row.absent)
        .map((row) => row.absent!),
    },
  },
  {
    name: 'a deeper re-export chain through another package',
    files: { 'module.tsx': deeperChainModule },
    reads: { 'shape.deepFn()': { client: 'deep-client' } },
    absent: { client: ['deep-server'] },
  },
  {
    name: 'a factory a query-distinct virtual module re-exports',
    files: { 'module.tsx': queryDistinctModule },
    serverFns: { issueServerFn: 'issue-handler' },
    absent: { client: ['issue-handler'] },
    bundlers: ['vite'],
  },
  {
    name: 'server fn builders with middleware called as factories',
    files: { 'module.tsx': factoryBuilderModule },
    exposed: ['myAuthedFn', 'deleteUserFn', 'x'],
    serverFns: {
      myAuthedFn: ['myAuthedFn', { auth: 'auth' }],
      deleteUserFn: ['deleteUserFn', { auth: 'auth', admin: 'admin' }],
    },
    reads: { 'shape.x': { client: 'fakeFn' } },
    absent: {
      client: ['MARK_AUTHED_HANDLER_BODY', 'MARK_DELETE_HANDLER_BODY'],
    },
  },
  ...handlerRows
    .filter((row) =>
      [
        'a named function expression',
        'a wrapper call',
        'a function declared after the server fn',
        'an imported function',
      ].includes(row.name),
    )
    .map(
      (row): Row => ({
        name: `a handler that is ${row.name}`,
        files: { ...handlerFiles, 'module.tsx': handlerModule(row.code) },
        serverFns: { fn: row.expected },
        ...onVite(row.name === 'an imported function'),
      }),
    ),
  ...Object.entries(forms).map(
    ([formName, form]): Row => ({
      name: `createServerFn through ${formName}`,
      files: {
        ...moduleFiles,
        'module.tsx': `${form.imports('@tanstack/react-start', 'createServerFn')}
${moduleImports}
${serverFnConstruct(form.callee('createServerFn'), form.wrap)}`,
      },
      serverFns: { fn: 'x' },
      reads: { 'shape.fn.method': { client: 'POST', ssr: 'POST' } },
      ...onVite(formName === 'a renamed import'),
    }),
  ),
]

const slug = (row: Row) => `r${rows.indexOf(row)}`

const serverMarker = (row: Row) => `MARK_SERVER_ONLY_${slug(row).toUpperCase()}`

function appFiles(list: Array<Row>) {
  const files: Record<string, string> = { ...libraryPackages }
  for (const row of list) {
    for (const [file, code] of Object.entries(row.files)) {
      files[`src/rows/${slug(row)}/${file}`] = /\.server\.[cm]?[jt]sx?$/.test(
        file,
      )
        ? `${code}\n;(globalThis as Record<string, unknown>).${serverMarker(row)} = true\n`
        : code
    }
  }
  for (const row of list) {
    if (row.exposed) {
      files[`src/rows/${slug(row)}/exposed.ts`] =
        `export { ${row.exposed.join(', ')} } from './module'\n`
    }
  }
  files['src/entry.ts'] = list
    .map(
      (row) =>
        `export * as ${slug(row)} from './rows/${slug(row)}/${row.exposed ? 'exposed' : 'module'}'\n`,
    )
    .join('')
  files['src/ssr-entry.ts'] = `export * from './entry'\n${callByIdExports}`
  return files
}

const settlePrelude = `const settle = async (read) => {
  try {
    return { value: await read() }
  } catch (error) {
    return { thrown: String(error?.message ?? error) }
  }
}
`

const clientScript = (list: Array<Row>) => `${requestsOfPrelude}${settlePrelude}
const results = {}
${list
  .map(
    (row) => `results.${slug(row)} = await (async () => {
  const shape = entry.${slug(row)}
  const fns = {}
  for (const name of ${JSON.stringify(Object.keys(row.serverFns ?? {}))}) {
    const fn = shape[name]
    fns[name] = {
      url: typeof fn?.url === 'string' ? fn.url : null,
      method: fn?.method,
      requests: typeof fn === 'function' ? (await requestsOf(fn)).map((request) => request.url) : null,
    }
  }
  return {
    fns,
    reads: {
${Object.entries(row.reads ?? {})
  .filter(([, read]) => 'client' in read)
  .map(
    ([expression]) =>
      `      ${JSON.stringify(expression)}: await settle(() => ${expression}),`,
  )
  .join('\n')}
    },
  }
})()`,
  )
  .join('\n')}
return results`

const ssrScript = (
  list: Array<Row>,
  client: Record<string, unknown>,
) => `${callByIdPrelude}${settlePrelude}
const clientResults = ${JSON.stringify(client)}
const results = {}
${list
  .map(
    (row) => `results.${slug(row)} = await (async () => {
  const shape = entry.${slug(row)}
  const fns = {}
  for (const name of ${JSON.stringify(Object.keys(row.serverFns ?? {}))}) {
    const { url, method } = clientResults.${slug(row)}?.fns?.[name] ?? {}
    fns[name] = {
      called: await settle(() => shape[name]()),
      byId: url ? await settle(() => callById(serverFnId(url), undefined, method)) : null,
    }
  }
  return {
    fns,
    reads: {
${Object.entries(row.reads ?? {})
  .filter(([, read]) => 'ssr' in read)
  .map(
    ([expression]) =>
      `      ${JSON.stringify(expression)}: await settle(() => ${expression}),`,
  )
  .join('\n')}
    },
  }
})()`,
  )
  .join('\n')}
return results`

interface Observed {
  fns: Record<string, any>
  reads: Record<string, unknown>
}

const settled = (expected: unknown) =>
  expected === throwsError
    ? { thrown: expect.any(String) }
    : { value: expected }

interface BuiltRows {
  build: StartBuild
  client: Record<string, Observed>
  ssr: Record<string, Observed>
}

async function buildRows(
  bundler: StartBundler,
  list: Array<Row>,
): Promise<BuiltRows> {
  const build = await buildStartShared({
    bundler,
    files: appFiles(list),
    entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
    // A minifier renames functions, and a row reads one's name.
    minify: false,
    start: { importProtection: { enabled: false } },
    packageJson: {
      name: 'app',
      private: true,
      type: 'module',
      dependencies: libraries,
    },
    symlinks: workspacePackageLinks(['@tanstack/start-client-core']),
    viteConfig: { plugins: [virtualFactories()] },
  })
  const client = (await build.client.run(clientScript(list))).result as Record<
    string,
    Observed
  >
  const ssr = (await build.ssr.run(ssrScript(list, client))).result as Record<
    string,
    Observed
  >
  return { build, client, ssr }
}

function expectRowWorks(row: Row, { build, client, ssr }: BuiltRows) {
  const name = slug(row)
  if (Object.keys(row.files).some((file) => /\.server\./.test(file))) {
    expect(
      build.client.where(serverMarker(row)),
      'the server-only modules in the client bundle',
    ).toBe('nowhere')
  }
  for (const environment of ['client', 'ssr'] as const) {
    for (const text of row.absent?.[environment] ?? []) {
      expect(build[environment].where(text), `${environment}: ${text}`).toBe(
        'nowhere',
      )
    }
  }
  for (const [fn, result] of Object.entries(row.serverFns ?? {})) {
    const { url, requests } = client[name]!.fns[fn]
    expect(url, `${fn}: the client's URL`).toMatch(/^\/_serverFn\/./)
    expect(requests, `${fn}: the requests of a client call`).toEqual([url])
    expect(ssr[name]!.fns[fn], `${fn} on the server`).toEqual({
      called: { value: result },
      byId: { value: result },
    })
  }
  for (const [expression, expected] of Object.entries(row.reads ?? {})) {
    for (const environment of ['client', 'ssr'] as const) {
      if (environment in expected) {
        const observed = environment === 'client' ? client : ssr
        expect(
          observed[name]!.reads[expression],
          `${environment}: ${expression}`,
        ).toEqual(settled(expected[environment]))
      }
    }
  }
}

describe.each(startBundlers)('%s build', (bundler) => {
  const list = rows.filter((row) =>
    (row.bundlers ?? startBundlers).includes(bundler),
  )
  let built: Promise<BuiltRows> | undefined
  const shared = () => (built ??= buildRows(bundler, list))
  afterAll(() =>
    built?.then(
      ({ build }) => build.close(),
      () => {},
    ),
  )

  test.each(list)('$name', async (row) => {
    expectRowWorks(row, await shared())
  })

  test('a build of modules importing a factory through re-export cycles ends', async () => {
    const files: Record<string, string> = {}
    reexportCycles.forEach((cycle, index) => {
      for (const [file, code] of Object.entries({
        ...cycle.files,
        'module.tsx': cycleModule,
      })) {
        files[`src/cycles/c${index}/${file}`] = code
      }
    })
    files['src/entry.ts'] = reexportCycles
      .map(
        (_, index) =>
          `export * as c${index} from './cycles/c${index}/module'\n`,
      )
      .join('')
    const ended = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: { importProtection: { enabled: false } },
    }).then(
      () => 'built',
      () => 'failed',
    )
    expect(['built', 'failed']).toContain(ended)
  })
})

describe('rsbuild build --watch', () => {
  const dirs = {
    reexportChain: 'src/edits/chain',
    aliasedEnvOnly: 'src/edits/aliased',
  }
  const inDir = (dir: string, files: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(files).map(([file, code]) => [`${dir}/${file}`, code]),
    )
  let rebuilt: Promise<StartBuild> | undefined
  const openRebuilt = closeAfterAll()
  const rebuild = () =>
    (rebuilt ??= openRebuilt(() =>
      buildStartShared({
        bundler: 'rsbuild',
        files: {
          ...inDir(dirs.reexportChain, factoryEdits.reexportChain.files),
          ...inDir(dirs.aliasedEnvOnly, factoryEdits.aliasedEnvOnly.files),
          'src/entry.ts': `export * as chain from './edits/chain/module'
export * as aliased from './edits/aliased/module'
`,
          'src/ssr-entry.ts': `export * from './entry'\n${callByIdExports}`,
        },
        entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        start: { importProtection: { enabled: false } },
        watchEdits: {
          ...inDir(dirs.reexportChain, factoryEdits.reexportChain.edit),
          ...inDir(dirs.aliasedEnvOnly, factoryEdits.aliasedEnvOnly.edit),
        },
      }),
    ))

  test('an edit of the module a re-export chain ends in recompiles its importers', async () => {
    const { client, ssr } = await rebuild()
    const call = `try {
  return { value: entry.chain.myFn() }
} catch (error) {
  return { thrown: String(error?.message ?? error) }
}`
    expect({
      client: (await client.run(call)).result,
      ssr: (await ssr.run(call)).result,
    }).toEqual({
      client: { value: 'server-only-value' },
      ssr: { thrown: expect.any(String) },
    })
  })

  test('an edit of an aliased env-only factory recompiles the server fn that calls it', async () => {
    const { client, ssr } = await rebuild()
    const { url } = (
      await client.run(`return { url: entry.aliased.serverFn.url }`)
    ).result as { url: string }
    expect(
      (
        await ssr.run(`${callByIdPrelude}${settlePrelude}
return {
  called: await settle(() => entry.aliased.serverFn()),
  byId: await settle(() => callById(serverFnId(${JSON.stringify(url)}))),
}`)
      ).result,
    ).toEqual({
      called: { thrown: expect.any(String) },
      byId: { thrown: expect.any(String) },
    })
  })
})
