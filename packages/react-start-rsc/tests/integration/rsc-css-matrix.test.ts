/**
 * RSC CSS delivery (SPEC J7.2, J7.3) on Vite dev: every RSC helper through
 * every import form styles the server component it renders.
 */
import { aroundAll, describe, expect, test } from 'vitest'
import { CARD_BACKGROUND, rscCssApp, stylesheetsOf } from './rsc-css-app'
import type { Row, RscCssApp } from './rsc-css-app'

const apis = [
  {
    api: 'renderServerComponent',
    consumer: 'renderable' as const,
    call: (callee: string, node: string) => `return ${callee}(${node})`,
  },
  {
    api: 'createCompositeComponent',
    consumer: 'composite' as const,
    call: (callee: string, node: string) =>
      `return ${callee}((props) => <>{${node}}{props.children}</>)`,
  },
  {
    api: 'renderToReadableStream',
    consumer: 'flight' as const,
    call: (callee: string, node: string) => `return flight(${callee}(${node}))`,
  },
]

const importForms = [
  {
    form: 'a named import',
    key: 'named',
    declaration: (api: string, from: string) =>
      `import { ${api} } from '${from}'\n`,
    callee: (api: string) => api,
  },
  {
    form: 'a renamed import',
    key: 'renamed',
    declaration: (api: string, from: string) =>
      `import { ${api} as rsc } from '${from}'\n`,
    callee: () => 'rsc',
  },
  {
    form: 'a namespace import',
    key: 'namespace',
    declaration: (_api: string, from: string) =>
      `import * as RSC from '${from}'\n`,
    callee: (api: string) => `RSC.${api}`,
  },
]

const modules = [
  { from: '@tanstack/react-start/rsc', key: 'start' },
  { from: '@tanstack/react-start-rsc', key: 'rsc' },
]

const matrix = importForms.flatMap((form) =>
  modules.flatMap(({ from, key }) =>
    apis.map((api) => ({
      ...form,
      ...api,
      from,
      row: {
        key: `${form.key}-${key}-${api.consumer}`,
        imports: form.declaration(api.api, from),
        body: api.call(form.callee(api.api), '<Card />'),
        consumer: api.consumer,
      } satisfies Row,
    })),
  ),
)

// An app module re-exporting a helper under another name
matrix.push({
  ...importForms[0]!,
  ...apis[0]!,
  form: "an app's renamed re-export",
  from: '@tanstack/react-start/rsc',
  row: {
    key: 'app-reexport',
    imports: `import { renderRsc } from '../rsc-helpers'\n`,
    body: 'return renderRsc(<Card />)',
    consumer: 'renderable',
  },
})

describe('RSC helpers by import form (Vite dev)', () => {
  let app: RscCssApp
  aroundAll(async (runSuite) => {
    app = await rscCssApp({
      rows: matrix.map(({ row }) => row),
      files: {
        'src/rsc-helpers.ts': `export { renderServerComponent as renderRsc } from '@tanstack/react-start/rsc'\n`,
      },
    })
    try {
      await runSuite()
    } finally {
      await app.close()
    }
  })

  test.each(matrix)(
    '$api through $form of $from styles the server component',
    async ({ row, consumer }) => {
      await expect
        .poll(() => app.style(row, '[data-testid=card]', 'background-color'), {
          timeout: 15_000,
        })
        .toBe(CARD_BACKGROUND)
      // J7.4: injection changes nothing else
      expect(await app.text(row)).toBe(
        consumer === 'composite' ? 'MARK_CARDMARK_SLOT' : 'MARK_CARD',
      )
    },
  )

  // J4.12: the client never loads a row's stylesheet itself (every row's client
  // module is the same caller stub: one row per consumer)
  test.each([
    ...new Map(matrix.map((entry) => [entry.consumer, entry])).values(),
  ])(
    "the client's module of $api through $form of $from loads no stylesheet",
    async ({ row }) => {
      expect(stylesheetsOf(await app.clientModules(row))).toEqual([])
    },
  )
})
