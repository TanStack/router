/**
 * React route HMR: after an edit the route renders the new component (SPEC J3.2, J3.3); its state (`count 1`)
 * survives exactly when React Refresh refreshed it. A hook-signature change and a rename remount once.
 */
import { describe } from 'vitest'
import { inPlace } from '../route-hmr-edit'
import { test } from '../test'
import type { RouterFixtures } from '../test'

const head = `import { createFileRoute } from '@tanstack/react-router'
import { useState, memo, forwardRef, Component } from 'react'
`

const body = (text: string, hooks = '') => `{
  const [n, setN] = useState(0)${hooks}
  return (
    <div>
      <p>${text}</p>
      <button onClick={() => setN(n + 1)}>inc</button>
      <p>count {n}</p>
    </div>
  )
}`

const route = (decls: string, options: string) =>
  `${head}${decls}\nexport const Route = createFileRoute('/')({ ${options} })\n`

type Bundler = 'vite' | 'rsbuild'

interface Row {
  name: string
  files: Record<string, string>
  ready: string
  /** Each edit, what it shows and, for a row with a counter, the count after it. */
  edits: Array<{
    files: Record<string, string>
    shows: string
    count?: 0 | 1
  }>
}

function versions(
  name: string,
  make: (v: number) => string,
  shows: (v: number) => string,
  count?: 0 | 1,
): Row {
  return {
    name,
    files: { 'routes/index.tsx': make(1) },
    ready: shows(1),
    edits: [2, 3].map((v) => ({
      files: { 'routes/index.tsx': make(v) },
      shows: shows(v),
      count,
    })),
  }
}

const bodyText = (v: number) => `body v${v}`

const rows: Array<Row> = [
  // main: the router kept a component React Refresh had no family for, showing the old code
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
  ),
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
  ),
  versions(
    'an unexported class',
    (v) =>
      route(
        `class Page extends Component {
  render() {
    return <p>class v${v}</p>
  }
}`,
        'component: Page',
      ),
    (v) => `class v${v}`,
  ),
  {
    name: 'a layout through a barrel that switches module',
    files: {
      'layouts/classic.tsx': `export function Shell() {\n  return <p>classic shell</p>\n}\n`,
      'layouts/modern.tsx': `export function Shell() {\n  return <p>modern shell</p>\n}\n`,
      'layouts/index.ts': `export { Shell } from './classic'\n`,
      'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Shell } from '../layouts'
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
        files: {
          'layouts/modern.tsx': `export function Shell() {\n  return <p>modern shell edited</p>\n}\n`,
        },
        shows: 'modern shell edited',
      },
    ],
  },
  // React Refresh patches these in place
  versions(
    'a function declaration',
    (v) => route(`function Page() ${body(bodyText(v))}`, 'component: Page'),
    bodyText,
    1,
  ),
  versions(
    'an inline arrow',
    (v) => route('', `component: () => ${body(bodyText(v))}`),
    bodyText,
    1,
  ),
  versions(
    'memo(Page)',
    (v) =>
      route(`function Page() ${body(bodyText(v))}`, 'component: memo(Page)'),
    bodyText,
    1,
  ),
  versions(
    'forwardRef(Page)',
    (v) =>
      route(
        `function Page() ${body(bodyText(v))}`,
        'component: forwardRef(Page)',
      ),
    bodyText,
    1,
  ),
  // main: a cast inside the higher-order call remounted the component on every save
  versions(
    'memo(Page as any)',
    (v) =>
      route(
        `function Page() ${body(bodyText(v))}`,
        'component: memo(Page as any)',
      ),
    bodyText,
    1,
  ),
  versions(
    'const Page = memo(function …)',
    (v) =>
      route(
        `const Page = memo(function Inner() ${body(bodyText(v))})`,
        'component: Page',
      ),
    bodyText,
    1,
  ),
  versions(
    'a lowercase function',
    (v) => route(`function page() ${body(bodyText(v))}`, 'component: page'),
    bodyText,
    1,
  ),
  versions(
    'an edit of the loader alone',
    (v) =>
      route(
        `const label = 'data v${v}'\nfunction Page() ${body('{Route.useLoaderData()}')}`,
        'component: Page, loader: () => label',
      ),
    (v) => `data v${v}`,
    1,
  ),
  {
    name: 'a component imported from another module',
    files: {
      'layouts/page.tsx': `import { useState } from 'react'\nexport function Page() ${body(bodyText(1))}\n`,
      'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Page } from '../layouts/page'
export const Route = createFileRoute('/')({ component: Page })
`,
    },
    ready: bodyText(1),
    edits: [2, 3].map((v) => ({
      files: {
        'layouts/page.tsx': `import { useState } from 'react'\nexport function Page() ${body(bodyText(v))}\n`,
      },
      shows: bodyText(v),
      count: 1,
    })),
  },
  {
    name: 'a hook-signature change',
    files: {
      'routes/index.tsx': route(
        `function Page() ${body(bodyText(1))}`,
        'component: Page',
      ),
    },
    ready: bodyText(1),
    edits: [2, 3].map((v) => ({
      files: {
        'routes/index.tsx': route(
          `function Page() ${body(`body v${v} {m}`, '\n  const [m] = useState(5)')}`,
          'component: Page',
        ),
      },
      shows: `body v${v} 5`,
      count: v === 2 ? 0 : 1,
    })),
  },
  {
    name: 'a rename',
    files: {
      'routes/index.tsx': route(
        `function Page() ${body(bodyText(1))}`,
        'component: Page',
      ),
    },
    ready: bodyText(1),
    edits: [2, 3].map((v) => ({
      files: {
        'routes/index.tsx': route(
          `function Renamed() ${body(bodyText(v))}`,
          'component: Renamed',
        ),
      },
      shows: bodyText(v),
      count: v === 2 ? 0 : 1,
    })),
  },
]

async function countOf(page: { text: (selector: string) => Promise<string> }) {
  const text = await page.text('#app')
  const m = /count (\d+)/.exec(text)
  return m ? Number(m[1]) : null
}

export function identitySuite(bundler: Bundler) {
  describe.each([false, true])(
    `${bundler}, react, autoCodeSplitting: %s`,
    (autoCodeSplitting) => {
      const run = async (
        row: Row,
        {
          expect,
          openRouteHmrPage,
        }: Pick<RouterFixtures, 'expect' | 'openRouteHmrPage'>,
      ) => {
        const counter = row.edits.some((e) => e.count !== undefined)
        const app = await openRouteHmrPage({
          bundler,
          pluginOptions: { autoCodeSplitting },
          files: row.files,
          ready: row.ready,
        })
        if (counter) {
          await app.click('button')
          await app.page.waitForText('count 1', { selector: '#app' })
        }
        for (const edit of row.edits) {
          expect(await app.edit(edit.files, edit.shows)).toEqual(inPlace)
          if (edit.count === undefined) {
            continue
          }
          expect(await countOf(app.page)).toBe(edit.count)
          if (edit.count === 0) {
            // remounted: the next edit starts from `count 1` again
            await app.click('button')
            await app.page.waitForText('count 1', { selector: '#app' })
          }
        }
      }
      test.for(rows)('$name', run)
    },
  )
}
