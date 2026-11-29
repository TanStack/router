// What a production client build drops around split code (SPEC G2, G8, G12):
// one app per bundler holds every route below, built once.
import { describe, expect, it } from 'vitest'
import { buildShared, clientMountEntry, head, routeApp } from '../build-harness'

type BundlerName = 'vite' | 'rspack' | 'webpack'

const unusedFunctions = `${head}function helper() { return 'MARK_HELPER' }
function unused() { return 'MARK_UNUSED_END' + helper() }
function ping(): number { return pong() + ('MARK_PING_END' + Math.random()).length }
function pong(): number { return ping() }
export const Route = createFileRoute('/')({ component: () => <p>{helper()}</p> })
`

const annotatedRoute = (
  path: string,
  annotation: string,
  marker: string,
) => `/** @jsxImportSource @emotion/react */
${head}import { format } from '../format'
${annotation}function makeLabel(text: string) {
  return format(text)
}
export const Route = createFileRoute('${path}')({
  component: () => {
    makeLabel('${marker}')
    return <p>{makeLabel('used')}</p>
  },
})
`

const exportedAnnotatedRoute = (path: string, declaration: string) =>
  `${head}import { format } from '../format'
/* #__NO_SIDE_EFFECTS__ */ ${declaration} makeLabel(text: string) {
  return format(text)
}
makeLabel('MARK_${path}_UNUSED_CALL')
export const Route = createFileRoute('/${path}')({
  component: () => <p>{makeLabel('used')}</p>,
})
`

// The entry exports them as `<name>Route`
const otherRoutes: Record<BundlerName, Record<string, string>> = {
  vite: {
    annotated: annotatedRoute(
      '/annotated',
      '/* #__NO_SIDE_EFFECTS__ */ ',
      'MARK_ANNOTATED_UNUSED_CALL',
    ),
    plain: annotatedRoute('/plain', '', 'MARK_PLAIN_UNUSED_CALL'),
    trailing: annotatedRoute(
      '/trailing',
      'const keep = 1; /* #__NO_SIDE_EFFECTS__ */\n',
      'MARK_TRAILING_UNUSED_CALL',
    ),
    exported: exportedAnnotatedRoute('exported', 'export function'),
    exportedDefault: exportedAnnotatedRoute(
      'exportedDefault',
      'export default function',
    ),
  },
  rspack: {
    annotated: annotatedRoute(
      '/annotated',
      '/* #__NO_SIDE_EFFECTS__ */ ',
      'MARK_ANNOTATED_UNUSED_CALL',
    ),
  },
  // webpack's minifier keeps an annotated unused call even unsplit
  webpack: {},
}

const markers = [
  'MARK_HELPER',
  'MARK_UNUSED_END',
  'MARK_PING_END',
  'MARK_ANNOTATED_UNUSED_CALL',
  'MARK_PLAIN_UNUSED_CALL',
  'MARK_TRAILING_UNUSED_CALL',
  'MARK_exported_UNUSED_CALL',
  'MARK_exportedDefault_UNUSED_CALL',
]

const results = new Map<BundlerName, ReturnType<typeof buildApp>>()

function appOf(bundler: BundlerName) {
  let result = results.get(bundler)
  if (!result) {
    result = buildApp(bundler)
    results.set(bundler, result)
  }
  return result
}

async function buildApp(bundler: BundlerName) {
  const others = otherRoutes[bundler]
  const app = await buildShared({
    bundler,
    env: 'client',
    files: routeApp(unusedFunctions, {
      env: 'client',
      files: {
        'format.ts': `export function format(text: string) {
  ;(globalThis as any).formatted = ((globalThis as any).formatted ?? 0) + 1
  return text.toUpperCase()
}
`,
        ...Object.fromEntries(
          Object.entries(others).map(([name, route]) => [
            `routes/${name}.tsx`,
            route,
          ]),
        ),
        'entry.ts': `${clientMountEntry}${Object.keys(others)
          .map(
            (name) =>
              `export { Route as ${name}Route } from './routes/${name}'\n`,
          )
          .join('')}`,
      },
    }),
  })
  try {
    const html: Record<string, string> = {}
    for (const name of ['', ...Object.keys(others)]) {
      const run = await app.run(
        `await entry.mount(entry.${name ? `${name}Route` : 'Route'}.options.component)`,
      )
      html[name || 'index'] = run.html!
    }
    return {
      where: Object.fromEntries(
        markers.map((marker) => [marker, app.where(marker)]),
      ),
      html,
    }
  } finally {
    await app.dispose()
  }
}

describe('the reference module only drops code that splitting left unused', () => {
  // Source: babel-dead-code-elimination's tests
  it.each(['vite', 'rspack', 'webpack'] as const)(
    'drops unused functions, one calling a helper of the split component, from a production client build (%s)',
    async (bundler) => {
      const { where, html } = await appOf(bundler)
      expect({
        unused: where.MARK_UNUSED_END,
        ping: where.MARK_PING_END,
        helper: where.MARK_HELPER,
        html: html.index,
      }).toEqual({
        unused: 'nowhere',
        ping: 'nowhere',
        helper: 'lazy',
        html: '<div id="root"><p>MARK_HELPER</p></div>',
      })
    },
  )
})

// The annotation moves with the function into whichever module holds it.
describe('a function annotated #__NO_SIDE_EFFECTS__', () => {
  it.each(['vite', 'rspack'] as const)(
    'loses its unused call and keeps rendering the used one in a production client build (%s)',
    async (bundler) => {
      const { where, html } = await appOf(bundler)
      expect({
        unusedCall: where.MARK_ANNOTATED_UNUSED_CALL,
        html: html.annotated,
      }).toEqual({
        unusedCall: 'nowhere',
        html: '<div id="root"><p>USED</p></div>',
      })
    },
  )

  it.each(['exported', 'exportedDefault'])(
    'keeps its annotation where a chunk copies it with an unused call (%s, vite)',
    async (name) => {
      const { where, html } = await appOf('vite')
      expect({
        unusedCall: where[`MARK_${name}_UNUSED_CALL`],
        html: html[name],
      }).toEqual({
        unusedCall: 'nowhere',
        html: '<div id="root"><p>USED</p></div>',
      })
    },
  )

  it('loses its unused call with the annotation trailing the statement before it (vite)', async () => {
    const { where, html } = await appOf('vite')
    expect({
      unusedCall: where.MARK_TRAILING_UNUSED_CALL,
      html: html.trailing,
    }).toEqual({
      unusedCall: 'nowhere',
      html: '<div id="root"><p>USED</p></div>',
    })
  })

  it('keeps the unused call without the annotation (vite)', async () => {
    const { where, html } = await appOf('vite')
    expect({
      unusedCall: where.MARK_PLAIN_UNUSED_CALL,
      html: html.plain,
    }).toEqual({
      unusedCall: expect.not.stringMatching(/^nowhere$/),
      html: '<div id="root"><p>USED</p></div>',
    })
  })
})
