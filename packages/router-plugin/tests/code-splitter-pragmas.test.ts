// A split route renders as its untouched copy (a module no route registers)
// renders through `@vitejs/plugin-react` (Oxc: leading pragmas only) and
// `@emotion/react` (SPEC J2.16).
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  expectMapsTo,
  positionAt,
  tokenOffsets,
} from '@tanstack/compiler-test-utils/source-maps'
import { describe, expect, it } from 'vitest'
import { head, loadRoute } from './route-app'
import type { RouteApp, RouteAppOptions } from './route-app'

const untouchedFile = 'untouched.tsx'

const prebundle = [
  '@emotion/react',
  '@emotion/react/jsx-runtime',
  '@emotion/react/jsx-dev-runtime',
]

function loadWithUntouched(code: string, options: RouteAppOptions = {}) {
  return loadRoute(code, {
    ...options,
    prebundle,
    files: { ...options.files, [untouchedFile]: code },
  })
}

/** The untouched file's route options; fails if the router compiled it. */
const untouched = `(await (async () => {
  const options = (await app(${JSON.stringify(untouchedFile)})).Route.options
  if (options.component && 'preload' in options.component) {
    throw new Error('the untouched copy was compiled as a route')
  }
  return options
})())`

/** Emotion gave the element a generated class (vs a plain `css` attribute). */
const emotionStyled = (html: string) => /class="css-/.test(html)

/** The component renders as the untouched file's; unsplit only with a warning (J2.8). */
async function expectRendersLikeUntouched(
  code: string,
  options: RouteAppOptions = {},
) {
  const route = await loadWithUntouched(code, options)
  const [rendered, expected] = await route.run<[string, string]>(
    `return [await render('component'), await renderComponent(${untouched}.component)]`,
  )
  if (!(await route.isLazy('component'))) {
    expectDiagnostic(await route.diagnostics(), {
      severity: 'warning',
      file: 'route.tsx',
      root: route.host.root,
    })
  }
  expect(rendered).toBe(expected)
  return expected
}

describe('split modules keep file-level JSX pragmas', () => {
  const styledRoute = (
    header: string,
  ) => `${header}export const Route = createFileRoute('/')({
  component: () => <div css={{ color: 'red' }}>styled</div>,
})
`

  it.each([
    ['on the first import', `/** @jsxImportSource @emotion/react */\n${head}`],
    ['as a line comment', `// @jsxImportSource @emotion/react\n${head}`],
    [
      'inside a file header',
      `/**\n * Header\n * @jsxImportSource @emotion/react\n */\n${head}`,
    ],
    // the notice stays in the route module (SPEC G12)
    [
      'inside a license comment',
      `/**\n * @license MIT\n * @jsxImportSource @emotion/react\n */\n${head}`,
    ],
    [
      'in a license comment ending on its value',
      `/*! @jsxImportSource @emotion/react*/\n${head}`,
    ],
  ])('keeps @jsxImportSource %s in effect', async (_, header) => {
    const rendered = await expectRendersLikeUntouched(styledRoute(header))
    expect(emotionStyled(rendered)).toBe(true)
  })

  it.each([
    [
      'its value on the next line',
      `/**\n * @license MIT\n * @jsxImportSource\n * @emotion/react\n */\n${head}`,
    ],
    [
      'no value on its line',
      `/**\n * @license MIT\n * Note @jsx\n * Copyright\n */\n${head}`,
    ],
  ])(
    'keeps a pragma name in a license comment with %s as ineffective as in the untouched file',
    async (_, header) => {
      const rendered = await expectRendersLikeUntouched(styledRoute(header))
      expect(emotionStyled(rendered)).toBe(false)
    },
  )

  it.each([
    ['a non-breaking space', '\u00a0'],
    ['a vertical tab', '\v'],
    ['a form feed', '\f'],
  ])(
    'keeps a pragma in a license comment separated from its value by %s as ineffective as in the untouched file',
    async (_, separator) => {
      const rendered = await expectRendersLikeUntouched(
        styledRoute(
          `/**\n * @license MIT\n * @jsxImportSource${separator}@emotion/react\n */\n${head}`,
        ),
      )
      expect(emotionStyled(rendered)).toBe(false)
    },
  )

  // No pragma to Oxc, one to TypeScript, which reads the chunk's copy.
  it('copies a pragma comment with its value on the next line into the split component as written', async () => {
    const comment = '/* @jsxImportSource\n@emotion/react */'
    const route = await loadWithUntouched(styledRoute(`${comment}\n${head}`))
    expect(
      (await route.loadedBy('component')).some((code) =>
        code.includes(comment),
      ),
    ).toBe(true)
    const [rendered, expected] = await route.run<[string, string]>(
      `return [await render('component'), await renderComponent(${untouched}.component)]`,
    )
    expect(rendered).toBe(expected)
  })

  // main: the chunk starts with the pragma comment, so Oxc reads it there.
  it('keeps a @jsxImportSource written after the imports as ineffective as in the untouched file (leading-pragma project)', async () => {
    const rendered = await expectRendersLikeUntouched(
      styledRoute(`${head}/** @jsxImportSource @emotion/react */\n`),
    )
    expect(emotionStyled(rendered)).toBe(false)
  })
  // The chunk carries the `@refresh` pragma alone (SPEC J2.16).
  it('keeps a @jsxImportSource written after the imports in a @refresh comment as ineffective, with HMR', async () => {
    const rendered = await expectRendersLikeUntouched(
      styledRoute(
        `${head}/**\n * @refresh reset\n * @jsxImportSource @emotion/react\n */\n`,
      ),
      { hmr: true },
    )
    expect(emotionStyled(rendered)).toBe(false)
  })

  // A lone CR is a line terminator (SPEC G6).
  it('maps the split component to its source line after a copied @refresh comment holding a lone CR, with HMR', async () => {
    const code = `${head}/* @refresh reset\r leave this comment */
export const Route = createFileRoute('/')({
  component: () => <p>marker</p>,
})
`
    const route = await loadRoute(code, { hmr: true })
    const { ids } = await route.modules()
    const chunk = ids['lazy component']
    expect(chunk, 'the split component module').toBeDefined()
    const served =
      await route.host.dev.vite.environments.client.transformRequest(chunk!)
    const [generated] = tokenOffsets(served!.code, { string: 'marker' })
    expect(generated, 'the component text in the chunk').toBeDefined()
    const [original] = tokenOffsets(code, { string: 'marker' })
    expectMapsTo(served!.map as never, positionAt(served!.code, generated!), {
      file: route.host.file('route.tsx'),
      mapUrl: route.host.file('route.tsx'),
      ...positionAt(code, original!),
    })
  })

  // The component calls the factory itself too (JSX as its only use: a
  // known-bugs-code-splitter pin).
  it('keeps @jsxRuntime classic and @jsx pragmas in effect', async () => {
    const rendered =
      await expectRendersLikeUntouched(`/** @jsxRuntime classic */
/** @jsx jsx */
${head}import { jsx } from '@emotion/react'
export const Route = createFileRoute('/')({
  component: () => <div css={{ color: 'red' }}>{jsx('b', null, 'styled')}</div>,
})
`)
    expect(emotionStyled(rendered)).toBe(true)
  })

  const sharedJsxRoute = `/** @jsxImportSource @emotion/react */
${head}const icon = <svg css={{ width: 1 }} />
export const Route = createFileRoute('/')({
  loader: () => ({ icon }),
  component: () => <div css={{ color: 'red' }}>{icon}</div>,
})
`

  it('keeps the pragma in effect for JSX the loader and the component share', async () => {
    const route = await loadWithUntouched(sharedJsxRoute)
    const [expected, rendered] = await route.run<[string, string]>(
      `const control = ${untouched}
return [
  await renderComponent(() => control.loader().icon),
  await renderComponent(() => options.loader().icon),
]`,
    )
    expect(emotionStyled(expected)).toBe(true)
    expect(rendered).toBe(expected)
  })

  // main: the chunk's shared import goes above the leading pragma.
  it('keeps the pragma in effect in every module that contains JSX', async () => {
    const rendered = await expectRendersLikeUntouched(sharedJsxRoute)
    expect(emotionStyled(rendered)).toBe(true)
  })
})

/** The route module as the dev server serves it, once the route loaded. */
async function referenceModule(route: RouteApp) {
  const { modules } = await route.modules()
  return modules.reference!
}

// SPEC G12 (#8504): copies in other modules are free.
describe('the route module keeps the license comments of the route file', () => {
  it('leading the file', async () => {
    const legal = '/*! Example Corp. | MIT License */'
    const route = await loadRoute(
      `${legal}\n${head}export const Route = createFileRoute('/')({
  component: () => <p>page</p>,
})`,
    )
    expect(await route.isLazy('component')).toBe(true)
    expect(await referenceModule(route)).toContain(legal)
  })

  it.each([
    {
      name: 'above a component the splitter moves into its chunk',
      legal: '/** @license Example Corp. | MIT License */',
      route: (legal: string) => `${head}${legal}
function Page() {
  return <p>page</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    },
    {
      name: 'above a declaration a deleted route option alone read',
      legal: '/* @preserve Example Corp. | MIT License */',
      route: (legal: string) => `${head}${legal}
const ssr = () => false
export const Route = createFileRoute('/')({
  ssr,
  component: () => <p>page</p>,
})
`,
      deleteNodes: ['ssr' as const],
    },
    ...[
      '/*! Example Corp. | MIT License */',
      '// @license Example Corp. | MIT License',
    ].map((legal) => ({
      name: `between the declarators of a list the splitter splits (${legal.slice(0, 2)})`,
      legal,
      route: (legal: string) => `${head}const version = 1, ${legal}
  Page = () => <p>page</p>
export { version }
export const Route = createFileRoute('/')({ component: Page })
`,
      deleteNodes: undefined,
    })),
    {
      name: 'between the declarators of a list the splitter moves whole',
      legal: '/*! Example Corp. | MIT License */',
      route: (legal: string) => `${head}const label = 'page', ${legal}
  Page = () => <p>{label}</p>
export const Route = createFileRoute('/')({ component: Page })
`,
      deleteNodes: undefined,
    },
    // a license comment ending the line of a moved declaration is written
    // for the code after it
    ...[
      '// @license Example Corp. | MIT License',
      '/*! Example Corp. | MIT License */',
    ].map((legal) => ({
      name: `ending the line of a component the splitter moves (${legal.slice(0, 2)})`,
      legal,
      route: (
        legal: string,
      ) => `${head}function Page() { return <p>page</p> } ${legal}
export const version = 1
export const Route = createFileRoute('/')({ component: Page })
`,
      deleteNodes: undefined,
    })),
  ])('$name', async ({ legal, route, deleteNodes }) => {
    const loaded = await loadRoute(route(legal), { deleteNodes })
    expect(await referenceModule(loaded)).toContain(legal)
  })
})
