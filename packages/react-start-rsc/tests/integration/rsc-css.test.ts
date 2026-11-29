/**
 * RSC CSS delivery (SPEC J7.2–J7.4, G15) through the real transport on Vite
 * dev: helper argument shapes, look-alikes that stay untouched, and forms
 * that are not recognised but must still work.
 */
import path from 'node:path'
import { aroundAll, describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  BADGE_BACKGROUND,
  CARD_BACKGROUND,
  GLOBAL_COLOR,
  renderableImport,
  rscCssApp,
  streamImport,
  stylesheetsOf,
} from './rsc-css-app'
import { computedStyle, errorsOf, waitForHydration } from './rsc-app'
import { openRscPage } from './rsc-serial'
import type { Row, RscCssApp } from './rsc-css-app'

const rows = {
  helperA: {
    key: 'helper-a',
    imports: `import { renderA } from '../pair'\n`,
    body: 'return renderA()',
    consumer: 'renderable',
  },
  helperB: {
    key: 'helper-b',
    imports: `import { renderB } from '../pair'\n`,
    body: 'return renderB()',
    consumer: 'renderable',
  },
  javascript: {
    key: 'javascript',
    imports: renderableImport,
    body: 'return renderServerComponent(<Card />)',
    consumer: 'renderable',
    jsx: true,
  },
  fragmentRenderable: {
    key: 'fragment-renderable',
    imports: renderableImport,
    body: `return renderServerComponent(<><Card /><Badge /></>)`,
    consumer: 'renderable',
  },
  fragmentComposite: {
    key: 'fragment-composite',
    imports: `import { createCompositeComponent } from '@tanstack/react-start/rsc'\n`,
    body: `return createCompositeComponent(() => <><Card /><Badge /></>)`,
    consumer: 'composite',
  },
  fragmentFlight: {
    key: 'fragment-flight',
    imports: streamImport,
    body: `return flight(renderToReadableStream(<><Card /><Badge /></>))`,
    consumer: 'flight',
  },
  globalCss: {
    key: 'global-css',
    imports: `import { renderPlain } from '../plain'\n`,
    body: `return renderPlain()`,
    consumer: 'renderable',
  },
  parenthesised: {
    key: 'parenthesised',
    imports: streamImport,
    body: `return flight(renderToReadableStream((<Card />)))`,
    consumer: 'flight',
  },
  asserted: {
    key: 'asserted',
    imports: streamImport,
    body: `return flight(renderToReadableStream(<Card /> as any))`,
    consumer: 'flight',
  },
  identifier: {
    key: 'identifier',
    imports: streamImport,
    body: `const node = <Card />
  return flight(renderToReadableStream(node))`,
    consumer: 'flight',
  },
  spread: {
    key: 'spread',
    imports: streamImport,
    body: `const args = [<Card />] as const
  return flight(renderToReadableStream(...args))`,
    consumer: 'flight',
  },
  ternary: {
    key: 'ternary',
    imports: streamImport,
    body: `let evaluations = 0
  const stream = renderToReadableStream((++evaluations, data) ? <Card /> : <Badge />)
  return flight(stream, evaluations)`,
    input: true,
    consumer: 'flight',
  },
  logicalAnd: {
    key: 'logical-and',
    imports: streamImport,
    body: `let evaluations = 0
  const stream = renderToReadableStream((++evaluations, data) && <Card />)
  return flight(stream, evaluations)`,
    input: true,
    consumer: 'flight',
  },
  logicalOr: {
    key: 'logical-or',
    imports: streamImport,
    body: `let evaluations = 0
  const stream = renderToReadableStream(((++evaluations, data) && <Card />) || <Badge />)
  return flight(stream, evaluations)`,
    input: true,
    consumer: 'flight',
  },
  ternaryFalse: {
    key: 'ternary-false',
    imports: streamImport,
    body: `let evaluations = 0
  const stream = renderToReadableStream((++evaluations, data) ? <Card /> : <Badge />)
  return flight(stream, evaluations)`,
    input: false,
    consumer: 'flight',
  },
  logicalFalse: {
    key: 'logical-false',
    imports: streamImport,
    body: `let evaluations = 0
  const stream = renderToReadableStream((++evaluations, data) && <Card />)
  return flight(stream, evaluations)`,
    input: false,
    consumer: 'flight',
  },
  options: {
    key: 'options',
    imports: streamImport,
    body: `function Boom(): never {
    throw new Error('MARK_BOOM')
  }
  let digest = ''
  const stream = renderToReadableStream(<Boom />, {
    onError: (error: Error) => {
      digest = 'MARK_DIGEST:' + error.message
      return digest
    },
  })
  const text = await new Response(stream).text()
  return { digest, streamCarriesDigest: text.includes('MARK_DIGEST') }`,
    consumer: 'value',
  },
  plainModel: {
    key: 'plain-model',
    imports: streamImport,
    body: `return flight(renderToReadableStream({ card: <Card />, label: 'MARK_MODEL' }))`,
    consumer: 'model',
  },
  blockComment: {
    key: 'block-comment',
    imports: streamImport,
    body: `return flight(renderToReadableStream(/* the card */ <Card />))`,
    consumer: 'flight',
  },
  lineComment: {
    key: 'line-comment',
    imports: streamImport,
    body: `return flight(renderToReadableStream(
    // the card
    <Card />,
  ))`,
    consumer: 'flight',
  },
  chained: {
    key: 'chained',
    imports: renderableImport,
    body: `return renderServerComponent(<Card />).then((value) => value)`,
    consumer: 'renderable',
  },
  // Look-alikes (SPEC G15) get exactly the user's arguments.
  foreignNamespace: {
    key: 'foreign-namespace',
    imports: `import * as RSC from 'other-rsc'\n`,
    body: `const effects: Array<string> = []
  return RSC.renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>)`,
    consumer: 'value',
  },
  foreignArguments: {
    key: 'foreign-arguments',
    imports: `import * as RSC from 'other-rsc'\n`,
    body: `const effects: Array<string> = []
  return RSC.renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>, (effects.push('first'), 'first'), (effects.push('second'), 2), effects)`,
    consumer: 'value',
  },
  shadowed: {
    key: 'shadowed',
    imports: renderableImport,
    body: `const effects: Array<string> = []
  const renderServerComponent = (...args) => ({ arity: args.length, label: args[0].props['data-label'], children: args[0].props.children, scalars: args.slice(1, 3), effects: [...effects] })
  return renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>)`,
    consumer: 'value',
  },
  shadowedArguments: {
    key: 'shadowed-arguments',
    imports: renderableImport,
    body: `const effects: Array<string> = []
  const renderServerComponent = (...args) => ({ arity: args.length, label: args[0].props['data-label'], children: args[0].props.children, scalars: args.slice(1, 3), effects: [...effects] })
  return renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>, (effects.push('first'), 'first'), (effects.push('second'), 2), effects)`,
    consumer: 'value',
  },
  shadowedNamespace: {
    key: 'shadowed-namespace',
    imports: `import * as RSC from '@tanstack/react-start/rsc'\n`,
    body: `const effects: Array<string> = []
  const RSC = {
    renderServerComponent: (...args) => ({ arity: args.length, label: args[0].props['data-label'], children: args[0].props.children, scalars: args.slice(1, 3), effects: [...effects] }),
  }
  return RSC.renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>)`,
    consumer: 'value',
  },
  shadowedNamespaceArguments: {
    key: 'shadowed-namespace-arguments',
    imports: `import * as RSC from '@tanstack/react-start/rsc'\n`,
    body: `const effects: Array<string> = []
  const RSC = {
    renderServerComponent: (...args) => ({ arity: args.length, label: args[0].props['data-label'], children: args[0].props.children, scalars: args.slice(1, 3), effects: [...effects] }),
  }
  return RSC.renderServerComponent(<Card data-effects={effects} data-label={effects.push('element') && 'original'}>original-child</Card>, (effects.push('first'), 'first'), (effects.push('second'), 2), effects)`,
    consumer: 'value',
  },
  // Not recognised forms (J7.2): CSS is not required, the call must work.
  reexported: {
    key: 'reexported',
    imports: `import { renderThing } from '../render'\n`,
    body: `return renderThing(<Card />)`,
    consumer: 'renderable',
  },
  wrapper: {
    key: 'wrapper',
    imports: `import { wrap } from '../wrap'\n`,
    body: `return wrap(<Card />)`,
    consumer: 'renderable',
  },
  variable: {
    key: 'variable',
    imports: renderableImport,
    body: `const render = renderServerComponent
  return render(<Card />)`,
    consumer: 'renderable',
  },
} satisfies Record<string, Row>

describe('RSC CSS through the real transport (Vite dev)', () => {
  let app: RscCssApp
  aroundAll(async (runSuite) => {
    app = await rscCssApp({
      rows: Object.values(rows),
      files: {
        ...Object.fromEntries(
          ['a', 'b'].map((name) => [
            `src/routes/pair-${name}.tsx`,
            `import { createFileRoute } from '@tanstack/react-router'
import { render } from '../rows/helper-${name}'
export const Route = createFileRoute('/pair-${name}')({
  loader: () => render(),
  component: () => <main>{Route.useLoaderData()}</main>,
})
`,
          ]),
        ),
        'src/pair.module.css': `.a { background: #fef3c7; } .b { background: #e0f2fe; }\n`,
        'src/pair.tsx': `import { renderServerComponent } from '@tanstack/react-start/rsc'
import styles from './pair.module.css'
function A() { return <div data-testid="card" className={styles.a}>MARK_A</div> }
function B() { return <div data-testid="badge" className={styles.b}>MARK_B</div> }
export function renderA() { return renderServerComponent(<A />) }
export function renderB() { return renderServerComponent(<B />) }
`,
        'src/plain.tsx': `import { renderServerComponent } from '@tanstack/react-start/rsc'
import './global.css'
export function renderPlain() {
  return renderServerComponent(<p className="plain" data-testid="plain">MARK_PLAIN</p>)
}
`,
        'src/render.ts': `export { renderServerComponent as renderThing } from '@tanstack/react-start/rsc'\n`,
        'src/wrap.tsx': `import { renderServerComponent } from '@tanstack/react-start/rsc'
export const wrap = (node: React.ReactNode) => renderServerComponent(node)
`,
        'node_modules/other-rsc/package.json': JSON.stringify({
          name: 'other-rsc',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/other-rsc/index.js': `export const renderServerComponent = (...args) => ({ arity: args.length, label: args[0].props['data-label'], children: args[0].props.children, scalars: args.slice(1, 3), effects: [...args[0].props['data-effects']] })\n`,
      },
      config: { optimizeDeps: { include: ['other-rsc'] } },
    })
    try {
      await runSuite()
    } finally {
      await app.close()
    }
  })

  test('two render helpers in one module each carry their component CSS', async () => {
    // Separate contexts: renderA's stylesheet must not mask renderB's
    for (const [name, marker, selector, expected] of [
      ['a', /MARK_A/, '[data-testid=card]', CARD_BACKGROUND],
      ['b', /MARK_B/, '[data-testid=badge]', BADGE_BACKGROUND],
    ] as const) {
      const page = await openRscPage(app.server, `/pair-${name}`)
      await page.locator('main', { hasText: marker }).waitFor()
      await waitForHydration(page)
      await expect
        .poll(() => computedStyle(page, selector, 'background-color'), {
          timeout: 15_000,
        })
        .toBe(expected)
      expect(errorsOf(page)).toEqual([])
    }
  })

  test('a JavaScript provider carries its stylesheet with the RSC payload', async () => {
    expect(await app.text(rows.javascript)).toBe('MARK_CARD')
    await expect
      .poll(
        () =>
          app.style(rows.javascript, '[data-testid=card]', 'background-color'),
        { timeout: 15_000 },
      )
      .toBe(CARD_BACKGROUND)
  })

  const cardBackground = (row: Row) =>
    app.style(row, '[data-testid=card]', 'background-color')

  test.each([
    { name: 'renderServerComponent', row: rows.fragmentRenderable },
    { name: 'createCompositeComponent', row: rows.fragmentComposite },
    { name: 'renderToReadableStream', row: rows.fragmentFlight },
  ])('$name with a fragment root styles every child', async ({ row }) => {
    await expect
      .poll(
        async () => ({
          card: await cardBackground(row),
          badge: await app.style(
            row,
            '[data-testid=badge]',
            'background-color',
          ),
        }),
        { timeout: 15_000 },
      )
      .toEqual({ card: CARD_BACKGROUND, badge: BADGE_BACKGROUND })
  })

  test('a render call in a helper module, with a global stylesheet, styles the server component', async () => {
    await expect
      .poll(() => app.style(rows.globalCss, '[data-testid=plain]', 'color'), {
        timeout: 15_000,
      })
      .toBe(GLOBAL_COLOR)
  })

  test.each([
    { wrapped: '(<Card />)', row: rows.parenthesised },
    { wrapped: '<Card /> as any', row: rows.asserted },
  ])('renderToReadableStream($wrapped) styles the stream', async ({ row }) => {
    await expect
      .poll(() => cardBackground(row), { timeout: 15_000 })
      .toBe(CARD_BACKGROUND)
    expect(await app.text(row)).toBe('MARK_CARD')
  })

  // CSS not required; dev warnings below.
  test.each([
    { name: 'an identifier', row: rows.identifier },
    { name: 'a spread', row: rows.spread },
  ])('renderToReadableStream with $name still renders', async ({ row }) => {
    expect(await app.text(row)).toBe('MARK_CARD')
  })

  // On main, a conditionally chosen element's stream has no CSS (SPEC J7.3).
  test.each([
    { argument: 'flag ? <Card /> : <Badge />', row: rows.ternary },
    { argument: 'flag && <Card />', row: rows.logicalAnd },
    { argument: '(flag && <Card />) || <Badge />', row: rows.logicalOr },
  ])('renderToReadableStream($argument) styles the stream', async ({ row }) => {
    await expect
      .poll(() => cardBackground(row), { timeout: 15_000 })
      .toBe(CARD_BACKGROUND)
  })

  // A false result must never become a card or hide a transport error.
  test.each([
    { row: rows.ternary, text: 'MARK_CARD' },
    { row: rows.ternaryFalse, text: 'MARK_BADGE' },
    { row: rows.logicalAnd, text: 'MARK_CARD' },
    { row: rows.logicalOr, text: 'MARK_CARD' },
    { row: rows.logicalFalse, text: '' },
  ])(
    'conditional stream $row.key selects its runtime input and evaluates it once',
    async ({ row, text }) => {
      expect(await app.text(row)).toBe(text)
      const selected = await app.page
        .locator(
          `section[data-row="${row.key}"] [data-testid=card], section[data-row="${row.key}"] [data-testid=badge]`,
        )
        .evaluateAll((elements) =>
          elements.map((element) => element.getAttribute('data-testid')),
        )
      expect(selected).toEqual(
        text === 'MARK_CARD'
          ? ['card']
          : text === 'MARK_BADGE'
            ? ['badge']
            : [],
      )
      expect(
        await app.page
          .locator(`section[data-row="${row.key}"] [data-evaluations]`)
          .getAttribute('data-evaluations'),
      ).toBe('1')
    },
  )

  // On main, the alternate branch had no CSS either (SPEC J7.3).
  test('a false ternary stream carries its selected badge CSS', async () => {
    await expect
      .poll(
        () =>
          app.style(
            rows.ternaryFalse,
            '[data-testid=badge]',
            'background-color',
          ),
        { timeout: 15_000 },
      )
      .toBe(BADGE_BACKGROUND)
  })

  // Undocumented `options` must not break; CSS not required (SPEC J7.3).
  test('renderToReadableStream(<JSX />, options) renders with the options', async () => {
    expect(JSON.parse(await app.text(rows.options))).toEqual({
      digest: 'MARK_DIGEST:MARK_BOOM',
      streamCarriesDigest: true,
    })
  })

  // Undocumented; CSS and warnings neither required nor forbidden (SPEC §2.2, J7.3).
  test('renderToReadableStream with a plain-data model streams the model', async () => {
    expect(await app.text(rows.plainModel)).toBe('MARK_MODELMARK_CARD')
  })

  // On main, the stream has no CSS and nothing tells the developer (SPEC J7.3).
  test.each([
    { name: 'an identifier', row: rows.identifier },
    { name: 'a spread', row: rows.spread },
  ])(
    'dev: renderToReadableStream with $name warns, naming the file',
    ({ row }) => {
      const server = app.server
      expectDiagnostic(server.diagnostics, {
        severity: 'warning',
        times: 1,
        file: path.join('src/rows', `${row.key}.tsx`),
        root: server.root,
      })
    },
  )

  test.each([
    { name: 'a foreign namespace', row: rows.foreignNamespace },
    { name: 'a shadowing local', row: rows.shadowed },
    { name: 'a local shadowing the namespace', row: rows.shadowedNamespace },
    {
      name: 'a foreign namespace with scalar arguments',
      row: rows.foreignArguments,
    },
    {
      name: 'a shadowing local with scalar arguments',
      row: rows.shadowedArguments,
    },
    {
      name: 'a shadowed namespace with scalar arguments',
      row: rows.shadowedNamespaceArguments,
    },
  ])(
    'a look-alike helper of $name gets exactly the arguments the code passes',
    async ({ row }) => {
      const multiple = row.body.includes("effects.push('first')")
      expect(JSON.parse(await app.text(row))).toEqual({
        arity: multiple ? 4 : 1,
        label: 'original',
        children: 'original-child',
        scalars: multiple ? ['first', 2] : [],
        effects: multiple ? ['element', 'first', 'second'] : ['element'],
      })
    },
  )

  test.each([
    { name: 'a project re-export', row: rows.reexported },
    { name: 'a project wrapper', row: rows.wrapper },
    { name: 'a variable', row: rows.variable },
  ])('renderServerComponent through $name still renders', async ({ row }) => {
    expect(await app.text(row)).toBe('MARK_CARD')
  })

  // J4.12: the client never loads a row's stylesheet itself
  test.each(Object.values(rows))(
    "the client's module of row $key loads no stylesheet",
    async (row) => {
      expect(stylesheetsOf(await app.clientModules(row))).toEqual([])
    },
  )

  describe('known bugs', () => {
    // On main, the comment renders into the RSC payload as visible text.
    test.each([
      { name: 'a block comment', row: rows.blockComment },
      { name: 'a line comment', row: rows.lineComment },
    ])(
      'renderToReadableStream does not render $name before the JSX argument',
      async ({ row }) => {
        expect(await app.text(row)).toBe('MARK_CARD')
        await expect
          .poll(() => cardBackground(row), { timeout: 15_000 })
          .toBe(CARD_BACKGROUND)
      },
    )

    // On main, a chained result renders without its CSS.
    test('renderServerComponent styles the server component when its result is chained', async () => {
      await expect
        .poll(() => cardBackground(rows.chained), { timeout: 15_000 })
        .toBe(CARD_BACKGROUND)
    })
  })
})
