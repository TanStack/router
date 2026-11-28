/**
 * Solid route HMR: after an edit the route renders the new code (SPEC J3.2, J3.3) and a component remounts no
 * more than solid-refresh's own patch makes it (`window.__mounts`: 1 per edit is the patch, 0 a component kept
 * with its `count 1`). solid-refresh keeps state only under `// @refresh granular` with the component's code and
 * reads unchanged. A cell that reloads is not asserted (the counters restart).
 */
import { describe } from 'vitest'
import { test } from '../test'
import type { Config } from '../../src/vite'
import type { RouterFixtures } from '../test'

type Bundler = 'vite' | 'rsbuild'

interface Cell {
  bundler: Bundler
  split: boolean
}

interface Edit {
  files: Record<string, string>
  shows: string
  /** Mounts of the route component during the edit (0: kept, with its count); `undefined`: not asserted. */
  mounts?: (cell: Cell) => number | undefined
  /** The edit may reload the page (then the counters restart). */
  reloads?: (cell: Cell) => boolean
  /** The edit reloads the page after an error the page logged (Vite, an import cycle with a route module). */
  failsThenReloads?: (cell: Cell) => boolean
}

interface Row {
  name: string
  files: Record<string, string>
  ready: string
  counter: boolean
  pluginOptions?: Partial<Config>
  edits: Array<Edit>
  /** A known bug from the edit of this index on: earlier edits run as a test, every edit as a `.fails` pin. */
  pinnedFrom?: (cell: Cell) => number | undefined
}

const head = `import { createFileRoute } from '@tanstack/solid-router'\n`
const signal = `import { createSignal } from 'solid-js'\n`

const mount = (name: string) =>
  `;((window as any).__mounts ??= {})[${JSON.stringify(name)}] = ((window as any).__mounts[${JSON.stringify(name)}] ?? 0) + 1`

const body = (text: string) => `{
  ${mount('page')}
  const [n, setN] = createSignal(0)
  return (
    <div>
      <p>${text}</p>
      <button onClick={() => setN(n() + 1)}>inc</button>
      <p>count {n()}</p>
    </div>
  )
}`

const route = (decls: string, options: string, pragma = '') =>
  `${pragma}${head}${signal}${decls}\nexport const Route = createFileRoute('/')({ ${options} })\n`

const granular = '// @refresh granular\n'

/** Mounts per cell: unsplit (both bundlers), Vite split, Rsbuild split. */
const mounts =
  (
    unsplit: number | undefined,
    viteSplit: number | undefined,
    rsbuildSplit: number | undefined,
  ) =>
  ({ bundler, split }: Cell) =>
    !split ? unsplit : bundler === 'vite' ? viteSplit : rsbuildSplit

function versions(
  name: string,
  make: (v: number) => string,
  shows: (v: number) => string,
  edit: Omit<Edit, 'files' | 'shows'> = {},
  counter = true,
): Row {
  return {
    name,
    counter,
    files: { 'routes/index.tsx': make(1) },
    ready: shows(1),
    edits: [2, 3].map((v) => ({
      files: { 'routes/index.tsx': make(v) },
      shows: shows(v),
      ...edit,
    })),
  }
}

const bodyText = (v: number) => `body v${v}`
const dataText = (v: number) => `data v${v}`

const dataModule = `import { getRouteApi } from '@tanstack/solid-router'
const api = getRouteApi('/')
export function Data() {
  const data = api.useLoaderData()
  return <p>{data()}</p>
}
`

const pureRoute = (pragma: string) => (v: number) =>
  `${pragma}${head}${signal}import { Data } from '../layouts/data'
function Page() ${body('<Data />')}
export const Route = createFileRoute('/')({ component: Page, loader: () => ${JSON.stringify(dataText(v))} })
`

// with `autoCodeSplitting`, solid-refresh stops later edits showing after a rename or removal (upstream)
const afterRenameOnRsbuildSplit = ({ bundler, split }: Cell) =>
  bundler === 'rsbuild' && split ? 1 : undefined

const afterRenameOnSplit = ({ split }: Cell) => (split ? 1 : undefined)

const fromTheRemovalOnSplit = ({ split }: Cell) => (split ? 0 : undefined)

const cyclePage = (v: number) =>
  `${signal}import { Route } from '../routes/index'\nexport function Page() ${body(`{Route.useLoaderData()()} body v${v}`)}\n`
const cycleRoute = (v: number) =>
  `${head}import { Page } from '../layouts/page'
export const Route = createFileRoute('/')({ component: Page, loader: () => ${JSON.stringify(dataText(v))} })
`

const shell = (text: string) =>
  `export function Shell() {\n  return <p>${text}</p>\n}\n`

const pendingRoute = (v: number) =>
  `${granular}${head}${signal}import { Data } from '../layouts/data'
function Page() ${body('<Data />')}
function Pending() {
  return <p>pending v${v}</p>
}
export const Route = createFileRoute('/')({ component: Page, pendingComponent: Pending, loader: () => ${JSON.stringify(dataText(v))} })
`

// the route component's chunk evaluates again with the component unchanged: kept only if the chunk carries
// the file's `@refresh granular`
const granularChunkRow: Row = {
  name: '@refresh granular, an edit of the loader and of a component sharing the route component chunk',
  counter: true,
  pluginOptions: {
    codeSplittingOptions: {
      defaultBehavior: [['component', 'pendingComponent'], ['loader']],
    },
  },
  files: {
    'layouts/data.tsx': dataModule,
    'routes/index.tsx': pendingRoute(1),
  },
  ready: dataText(1),
  edits: [2, 3].map((v) => ({
    files: { 'routes/index.tsx': pendingRoute(v) },
    shows: dataText(v),
    mounts: mounts(0, 0, 0),
  })),
}

const groupedRoute = (
  loader: (text: string) => { decls: string; option: string },
  v: number,
  staleTime: number,
  pragma = '',
) => {
  const { decls, option } = loader(JSON.stringify(dataText(v)))
  return `${pragma}${head}${signal}import { Data } from '../layouts/data'
${decls}function Page() ${body('<Data />')}
export const Route = createFileRoute('/')({ component: Page, ${option}, staleTime: ${staleTime} })
`
}

const conditionalRoute = (flag: boolean, staleTime: number) =>
  route(
    `const flag = ${flag}
function Wide() {
  return <p>wide layout</p>
}
function Narrow() {
  return <p>narrow layout</p>
}
const Page = flag ? Wide : Narrow`,
    `component: Page, staleTime: ${staleTime}`,
  )

const grouped: Partial<Config> = {
  codeSplittingOptions: { defaultBehavior: [['component', 'loader']] },
}

// main on Rsbuild: Rspack's lazy-compilation proxy answers every later `import()` of a self-accepting chunk with
// its first module, so an edit of a loader grouped with a component never showed
const groupedLoaderRows: Array<Row> = (
  [
    ['', (text: string) => ({ decls: '', option: `loader: () => ${text}` })],
    [
      ' function of the file',
      (text: string) => ({
        decls: `function loadData() {\n  return ${text}\n}\n`,
        option: 'loader: loadData',
      }),
    ],
  ] as const
).map(([shape, loader]) => ({
  name: `a loader${shape} sharing the route component chunk`,
  counter: true,
  pluginOptions: grouped,
  files: {
    'layouts/data.tsx': dataModule,
    'routes/index.tsx': groupedRoute(loader, 1, 1),
  },
  ready: dataText(1),
  edits: [2, 3].map((v) => ({
    files: { 'routes/index.tsx': groupedRoute(loader, v, 1) },
    shows: dataText(v),
    mounts: mounts(1, 1, 1),
  })),
}))

const arrowLoader = (text: string) => ({
  decls: '',
  option: `loader: () => ${text}`,
})

// the route module evaluates again with its split chunk unchanged
const keptOptionRows: Array<Row> = [
  {
    name: 'a conditional, then an option the route module keeps',
    counter: false,
    files: { 'routes/index.tsx': conditionalRoute(true, 1) },
    ready: 'wide layout',
    edits: [
      {
        files: { 'routes/index.tsx': conditionalRoute(false, 1) },
        shows: 'narrow layout',
      },
      {
        files: { 'routes/index.tsx': conditionalRoute(false, 2) },
        shows: 'narrow layout',
      },
      {
        files: { 'routes/index.tsx': conditionalRoute(false, 3) },
        shows: 'narrow layout',
      },
    ],
  },
  {
    name: 'a grouped loader edited, then an option the route module keeps',
    counter: true,
    pluginOptions: grouped,
    files: {
      'layouts/data.tsx': dataModule,
      'routes/index.tsx': groupedRoute(arrowLoader, 1, 1),
    },
    ready: dataText(1),
    edits: [
      {
        files: { 'routes/index.tsx': groupedRoute(arrowLoader, 2, 1) },
        shows: dataText(2),
        mounts: mounts(1, 1, 1),
      },
      ...[2, 3].map((staleTime) => ({
        files: { 'routes/index.tsx': groupedRoute(arrowLoader, 2, staleTime) },
        shows: dataText(2),
        mounts: mounts(1, 1, 0),
      })),
    ],
  },
]

export const rows: Array<Row> = [
  versions(
    'a function declaration',
    (v) => route(`function Page() ${body(bodyText(v))}`, 'component: Page'),
    bodyText,
    { mounts: mounts(1, 1, 1) },
  ),
  versions(
    'an inline arrow',
    (v) => route('', `component: () => ${body(bodyText(v))}`),
    bodyText,
    { mounts: mounts(1, 1, 1) },
  ),
  versions(
    'a lowercase function',
    (v) => route(`function page() ${body(bodyText(v))}`, 'component: page'),
    bodyText,
    { mounts: mounts(1, 1, 1) },
  ),
  versions(
    'an edit of the loader alone',
    (v) =>
      route(
        `const label = ${JSON.stringify(dataText(v))}\nfunction Page() ${body('{Route.useLoaderData()()}')}`,
        'component: Page, loader: () => label',
      ),
    dataText,
    { mounts: mounts(1, 1, 0) },
  ),
  {
    name: '@refresh granular, an edit of the loader alone, the component reading nothing of the file',
    counter: true,
    files: {
      'layouts/data.tsx': dataModule,
      'routes/index.tsx': pureRoute(granular)(1),
    },
    ready: dataText(1),
    edits: [2, 3].map((v) => ({
      files: { 'routes/index.tsx': pureRoute(granular)(v) },
      shows: dataText(v),
      mounts: mounts(0, 0, 0),
    })),
  },
  granularChunkRow,
  ...groupedLoaderRows,
  versions(
    '@refresh granular, a body edit',
    (v) =>
      route(
        `function Page() ${body(bodyText(v))}`,
        'component: Page',
        granular,
      ),
    bodyText,
    { mounts: mounts(1, 1, 1) },
  ),
  // main: a chunk evaluated again on its own kept showing the old branch of the condition
  versions(
    'a conditional behind a const',
    (v) =>
      route(
        `const flag = ${v !== 2}
function Wide() {
  return <p>wide layout v${v}</p>
}
function Narrow() {
  return <p>narrow layout v${v}</p>
}
const Page = flag ? Wide : Narrow`,
        'component: Page',
      ),
    (v) => `${v !== 2 ? 'wide' : 'narrow'} layout v${v}`,
    {},
    false,
  ),
  ...keptOptionRows,
  versions(
    "a factory's result",
    (v) =>
      route(
        `function makePage(options: { title: string }) {
  return function Inner() {
    return <p>{options.title}</p>
  }
}
const Page = makePage({ title: 'title v${v}' })`,
        'component: Page',
      ),
    (v) => `title v${v}`,
    {},
    false,
  ),
  // main: kept showing the old module's component (same import, same proxy name) until a reload
  {
    name: 'a layout through a barrel that switches module, then the new module edited',
    counter: false,
    files: {
      'layouts/classic.tsx': shell('classic shell'),
      'layouts/modern.tsx': shell('modern shell'),
      'layouts/index.ts': `export { Shell } from './classic'\n`,
      'routes/index.tsx': `${head}import { Shell } from '../layouts'
export const Route = createFileRoute('/')({ component: Shell })
`,
    },
    ready: 'classic shell',
    edits: [
      {
        files: { 'layouts/index.ts': `export { Shell } from './modern'\n` },
        shows: 'modern shell',
      },
      {
        files: { 'layouts/modern.tsx': shell('modern shell edited') },
        shows: 'modern shell edited',
      },
    ],
  },
  {
    name: "the route file's import moves to another module, then that module edited",
    counter: false,
    files: {
      'layouts/classic.tsx': shell('classic shell'),
      'layouts/modern.tsx': shell('modern shell'),
      'routes/index.tsx': `${head}import { Shell } from '../layouts/classic'
export const Route = createFileRoute('/')({ component: Shell })
`,
    },
    ready: 'classic shell',
    edits: [
      {
        files: {
          'routes/index.tsx': `${head}import { Shell } from '../layouts/modern'
export const Route = createFileRoute('/')({ component: Shell })
`,
        },
        shows: 'modern shell',
      },
      {
        files: { 'layouts/modern.tsx': shell('modern shell edited') },
        shows: 'modern shell edited',
      },
    ],
  },
  {
    name: 'a component in another module, its body edited',
    counter: true,
    files: {
      'layouts/page.tsx': `${signal}export function Page() ${body(bodyText(1))}\n`,
      'routes/index.tsx': `${head}import { Page } from '../layouts/page'
export const Route = createFileRoute('/')({ component: Page })
`,
    },
    ready: bodyText(1),
    edits: [2, 3].map((v) => ({
      files: {
        'layouts/page.tsx': `${signal}export function Page() ${body(bodyText(v))}\n`,
      },
      shows: bodyText(v),
      mounts: mounts(1, 1, 1),
    })),
  },
  {
    name: 'a component in a module that imports the route file, the loader edited',
    counter: true,
    files: {
      'layouts/page.tsx': cyclePage(1),
      'routes/index.tsx': cycleRoute(1),
    },
    ready: `${dataText(1)} body v1`,
    edits: [2, 3].map((v) => ({
      files: { 'routes/index.tsx': cycleRoute(v) },
      shows: `${dataText(v)} body v1`,
      mounts: mounts(0, 0, 0),
    })),
  },
  {
    name: 'the same, then the component body twice, then the loader',
    counter: true,
    files: {
      'layouts/page.tsx': cyclePage(1),
      'routes/index.tsx': cycleRoute(1),
    },
    ready: `${dataText(1)} body v1`,
    edits: [
      {
        files: { 'routes/index.tsx': cycleRoute(2) },
        shows: `${dataText(2)} body v1`,
        mounts: mounts(0, 0, 0),
      },
      ...[2, 3].map(
        (v): Edit => ({
          files: { 'layouts/page.tsx': cyclePage(v) },
          shows: `${dataText(2)} body v${v}`,
          failsThenReloads: ({ bundler, split }) =>
            bundler === 'vite' && !split,
          mounts: mounts(1, 1, 1),
        }),
      ),
      {
        files: { 'routes/index.tsx': cycleRoute(3) },
        shows: `${dataText(3)} body v3`,
        mounts: mounts(0, 0, 0),
      },
    ],
  },
  // Unsplit: a module that lost a component reloads the page once (J3.3). Split (this row and the next two,
  // upstream, oracle/KNOWN-BUGS.md): solid-refresh keeps a removed component's name in `hot.data` and invalidates
  // every later evaluation, so later edits do not show until a reload.
  {
    name: 'a rename, then two body edits',
    counter: true,
    files: {
      'routes/index.tsx': route(
        `function Page() ${body(bodyText(1))}`,
        'component: Page',
      ),
    },
    ready: bodyText(1),
    edits: [2, 3, 4].map((v) => ({
      files: {
        'routes/index.tsx': route(
          `function Renamed() ${body(bodyText(v))}`,
          'component: Renamed',
        ),
      },
      shows: bodyText(v),
      reloads: ({ split }) => v === 2 && !split,
      mounts: ({ bundler, split }) =>
        v === 2 && bundler === 'rsbuild' && split ? undefined : 1,
    })),
    pinnedFrom: afterRenameOnSplit,
  },
  ...(
    [
      ['', 'before', afterRenameOnRsbuildSplit],
      [' after the route component', 'after', fromTheRemovalOnSplit],
    ] as const
  ).map(([where, order, pinnedFrom]): Row => {
    const helper = 'function Helper() {\n  return <span> helper</span>\n}\n'
    const page = `function Page() ${body(`${bodyText(1)}<Helper />`)}\n`
    return {
      name: `a helper component${where} removed, then two body edits`,
      counter: true,
      files: {
        'routes/index.tsx': route(
          order === 'before' ? helper + page : page + helper,
          'component: Page',
        ),
      },
      ready: `${bodyText(1)} helper`,
      edits: [2, 3, 4].map((v) => ({
        files: {
          'routes/index.tsx': route(
            `function Page() ${body(bodyText(v))}`,
            'component: Page',
          ),
        },
        shows: bodyText(v),
        reloads: ({ split }) => v === 2 && !split,
        mounts: ({ bundler, split }) =>
          !split ? 1 : v === 2 && bundler === 'rsbuild' ? undefined : 1,
      })),
      pinnedFrom,
    }
  }),
]

async function countOf(page: { text: (selector: string) => Promise<string> }) {
  const m = /count (\d+)/.exec(await page.text('#app'))
  return m ? Number(m[1]) : null
}

export function solidIdentitySuite(bundler: Bundler) {
  describe.each([false, true])(
    `${bundler}, solid, autoCodeSplitting: %s`,
    (split) => {
      const cell: Cell = { bundler, split }
      /** Runs the row's `edits`; from index `outcomeFrom` on, each edit is the pin's outcome (an assertion). */
      const run = async (
        row: Row,
        edits: Array<Edit>,
        outcomeFrom: number,
        {
          expect,
          openRouteHmrPage,
        }: Pick<RouterFixtures, 'expect' | 'openRouteHmrPage'>,
      ) => {
        const app = await openRouteHmrPage({
          bundler,
          target: 'solid',
          pluginOptions: { ...row.pluginOptions, autoCodeSplitting: split },
          files: row.files,
          ready: row.ready,
        })
        const mounted = () => app.evaluate<number>('window.__mounts?.page ?? 0')
        const toCountOne = async () => {
          if ((await countOf(app.page)) !== 1) {
            await app.click('button')
            await app.page.waitForText('count 1', { selector: '#app' })
          }
        }
        if (row.counter) {
          await toCountOne()
        }
        for (const [index, edit] of edits.entries()) {
          const before = await mounted()
          const result = await app.edit(edit.files, edit.shows, {
            outcome: index >= outcomeFrom,
          })
          // in a pin, an edit before the pinned one is a prerequisite (pins-setup.ts)
          const prerequisite =
            Number.isFinite(outcomeFrom) && index < outcomeFrom
          await (async () => {
            if (edit.failsThenReloads?.(cell)) {
              expect(result.reloaded).toBe(true)
            } else {
              expect(result.errors).toEqual([])
            }
            if (!edit.reloads?.(cell) && !edit.failsThenReloads?.(cell)) {
              expect(result.reloaded).toBe(false)
            }
            const expected = edit.mounts?.(cell)
            if (!result.reloaded && expected !== undefined) {
              expect((await mounted()) - before).toBe(expected)
              if (expected === 0) {
                expect(await countOf(app.page)).toBe(1)
              }
            }
          })().catch((error: unknown) => {
            throw prerequisite
              ? new Error(
                  `edit ${index}, before the pinned one: ${String(error)}`,
                )
              : error
          })
          if (row.counter) {
            await toCountOne()
          }
        }
      }
      const pinnedFrom = (row: Row) => row.pinnedFrom?.(cell)
      test.for(rows.filter((row) => pinnedFrom(row) !== 0))(
        '$name',
        (row, { expect, openRouteHmrPage }) =>
          run(row, row.edits.slice(0, pinnedFrom(row)), Infinity, {
            expect,
            openRouteHmrPage,
          }),
      )
      const pinned = rows.filter((row) => pinnedFrom(row) !== undefined)
      if (pinned.length > 0) {
        test.for(pinned)(
          '$name: every edit',
          { fails: true },
          (row, { expect, openRouteHmrPage }) =>
            run(row, row.edits, pinnedFrom(row)!, { expect, openRouteHmrPage }),
        )
      }
    },
  )
}
