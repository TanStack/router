/**
 * The RSC CSS suites (SPEC J7) on a Vite dev server: one page section per
 * row, each a module whose server function renders a server component with
 * an RSC helper. Rows have their own CSS module and error boundary. How the
 * CSS travels is never asserted (SPEC §5), only that the component is styled.
 */
import { openPage } from '@tanstack/compiler-test-utils/browser'
import {
  computedStyle,
  devStylesGone,
  openRscDevServer,
  visit,
  waitForHydration,
} from './rsc-app'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { Page } from '@tanstack/compiler-test-utils/test'

export const CARD_BACKGROUND = 'rgb(254, 243, 199)'
export const BADGE_BACKGROUND = 'rgb(224, 242, 254)'
export const GLOBAL_COLOR = 'rgb(1, 2, 3)'

/** How the page consumes the row's server function result. */
export type Consumer = 'renderable' | 'composite' | 'flight' | 'model' | 'value'

export interface Row {
  key: string
  imports: string
  body: string
  consumer: Consumer
  jsx?: boolean
  input?: boolean
}

/**
 * The local server components a row uses, with its CSS module. Local, not
 * exported: Vite's RSC plugin delivers an exported component's CSS itself.
 */
function localComponents(row: Row): string {
  const card = row.body.includes('Card')
  const badge = row.body.includes('Badge')
  if (!card && !badge) {
    return ''
  }
  return `import styles from './${row.key}.module.css'
${
  card
    ? `function Card({ children }${row.jsx ? '' : ': { children?: React.ReactNode }'}) {
  return <div className={styles.card} data-testid="card">MARK_CARD{children}</div>
}
`
    : ''
}${
    badge
      ? `function Badge() {
  return <span className={styles.badge} data-testid="badge">MARK_BADGE</span>
}
`
      : ''
  }`
}

function rowModule(row: Row): string {
  return `import { createServerFn } from '@tanstack/react-start'
${row.imports}${localComponents(row)}
const flight = (stream${row.jsx ? '' : ': ReadableStream'}, evaluations = 0) =>
  new Response(stream, { headers: { 'Content-Type': 'text/x-component', 'X-Evaluations': String(evaluations) } })
export const render = createServerFn().validator((data${row.jsx ? '' : ': unknown'}) => data).handler(async ({ data }) => {
${row.body}
})
`
}

function section(row: Row, index: number): string {
  const result = `data.r${index}`
  const content = {
    renderable: `<Settled result={${result}}>{(value) => value}</Settled>`,
    composite: `<Settled result={${result}}>{(value) => (
          <CompositeComponent src={value}>
            <em data-testid="slot">MARK_SLOT</em>
          </CompositeComponent>
        )}</Settled>`,
    flight: `<Flight render={call${index}} />`,
    model: `<Flight render={call${index}} model />`,
    value: `<Settled result={${result}}>{(value) => <pre data-testid="value">{JSON.stringify(value)}</pre>}</Settled>`,
  }[row.consumer]
  return `      <section data-row="${row.key}">
        <Boundary><Suspense fallback={null}>${content}</Suspense></Boundary>
      </section>`
}

/** The page: its loader calls every row's server fn but the `flight` ones. */
function pageRoute(rows: Array<Row>): string {
  const loaded = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.consumer !== 'flight' && row.consumer !== 'model')
  return `import { createFileRoute } from '@tanstack/react-router'
import { CompositeComponent, createFromFetch } from '@tanstack/react-start/rsc'
import { Component, Suspense, useEffect, useState } from 'react'
${rows.map((row, index) => `import { render as render${index} } from '../rows/${row.key}'`).join('\n')}
${rows.map((row, index) => `const call${index} = () => render${index}(${row.input === undefined ? '' : `{ data: ${row.input} }`})`).join('\n')}

type Result = { value: any } | { error: string }
const settle = (promise: Promise<unknown>): Promise<Result> =>
  promise.then(
    (value) => ({ value }),
    (error) => ({ error: String(error) }),
  )

export const Route = createFileRoute('/')({
  loader: async () => {
    const [${loaded.map(({ index }) => `r${index}`).join(', ')}] = await Promise.all([
${loaded.map(({ index }) => `      settle(call${index}()),`).join('\n')}
    ])
    return { ${loaded.map(({ index }) => `r${index}`).join(', ')} }
  },
  component: Page,
})

function Failed({ error }: { error: string }) {
  return <p data-testid="error">ERROR {error}</p>
}

class Boundary extends Component<{ children: React.ReactNode }, { error?: string }> {
  state: { error?: string } = {}
  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) }
  }
  render() {
    return this.state.error ? <Failed error={this.state.error} /> : this.props.children
  }
}

function Settled({ result, children }: { result: Result; children: (value: any) => React.ReactNode }) {
  return 'error' in result ? <Failed error={result.error} /> : <>{children(result.value)}</>
}

// One call per row, however often React mounts its section.
const decoded = new Map<unknown, Promise<unknown>>()
function Flight({ render, model = false }: { render: () => Promise<Response>; model?: boolean }) {
  const [decodedTree, setDecodedTree] = useState<{ value: unknown } | null>(null)
  const [error, setError] = useState('')
  const [evaluations, setEvaluations] = useState('')
  useEffect(() => {
    let tree = decoded.get(render)
    if (!tree) {
      tree = createFromFetch(render().then((response) => {
        setEvaluations(response.headers.get('X-Evaluations') ?? '')
        return response
      }))
      decoded.set(render, tree)
    }
    tree.then((value) => setDecodedTree({ value }), (reason) => setError(String(reason)))
  }, [])
  if (error) {
    return <Failed error={error} />
  }
  const tree = decodedTree?.value
  if (model) {
    if (!tree || typeof tree !== 'object' || !('card' in tree) || !('label' in tree) || tree.label !== 'MARK_MODEL') {
      return decodedTree === null ? null : <Failed error="original model shape missing" />
    }
    return <><output data-model>{tree.label as string}</output>{tree.card as React.ReactNode}</>
  }
  return <><span data-flight-ready={decodedTree !== null} data-evaluations={evaluations} />{tree as React.ReactNode}</>
}

function Page() {
  const data = Route.useLoaderData()
  return (
    <main>
${rows.map(section).join('\n')}
    </main>
  )
}
`
}

export const streamImport = `import { renderToReadableStream } from '@tanstack/react-start/rsc'\n`
export const renderableImport = `import { renderServerComponent } from '@tanstack/react-start/rsc'\n`

export interface RscCssApp {
  server: DevServer
  page: Page
  text: (row: Row) => Promise<string>
  /** The computed style in a row's section, `missing` without the element. */
  style: (row: Row, selector: string, property: string) => Promise<string>
  clientModules: (row: Row) => Promise<Array<string>>
  close: () => Promise<void>
}

export async function rscCssApp(options: {
  rows: Array<Row>
  files?: Record<string, string>
  config?: Record<string, unknown>
}): Promise<RscCssApp> {
  const opened = await openPage('about:blank')
  let server: DevServer | undefined
  const close = async () => {
    await opened.close()
    await server?.close()
  }
  try {
    server = await openRscDevServer({
      browser: true,
      files: {
        'src/global.css': `.plain { color: rgb(1, 2, 3); }\n`,
        ...options.files,
        ...Object.fromEntries(
          options.rows.flatMap((row) => [
            [`src/rows/${row.key}.${row.jsx ? 'jsx' : 'tsx'}`, rowModule(row)],
            [
              `src/rows/${row.key}.module.css`,
              // Vite's scoped class names hash the content: keep rows distinct
              `/* ${row.key} */\n.card { background: #fef3c7; }\n.badge { background: #e0f2fe; }\n`,
            ],
          ]),
        ),
        'src/routes/index.tsx': pageRoute(options.rows),
      },
      config: options.config,
    })
    const started = server
    const page = await visit(opened.page, server, '/')
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('section[data-row]')].every(
          (element) =>
            element.textContent !== '' ||
            element.querySelector('[data-flight-ready="true"]') !== null,
        ),
      undefined,
      { timeout: 30_000 },
    )
    await waitForHydration(page)
    await devStylesGone(page)
    const inRow = (row: Row, selector = '') =>
      `section[data-row="${row.key}"] ${selector}`.trim()
    return {
      server: started,
      page,
      text: async (row) => (await page.locator(inRow(row)).textContent()) ?? '',
      style: async (row, selector, property) =>
        (await page.locator(inRow(row, selector)).count()) === 0
          ? 'missing'
          : computedStyle(page, inRow(row, selector), property),
      clientModules: async (row) =>
        Object.keys(
          await started.load(
            `/src/rows/${row.key}.${row.jsx ? 'jsx' : 'tsx'}`,
            {
              environment: 'client',
              skip: /\/node_modules\/|^\/@(vite|react-refresh)\b/,
            },
          ),
        ),
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}

export function stylesheetsOf(urls: Array<string>): Array<string> {
  return urls.filter((url) => /\.css\b|\/src\/plain/.test(url))
}
