/**
 * JSX of split route options (SPEC J2.4, G1): a component the loader's and
 * the component's chunks share stays one component, and JSX text survives
 * splitting.
 */
import { expect, it } from 'vitest'
import { expectValidModules, head, loadRoute } from './route-app'

/** What `<name />` renders, and whether it is the component the loader returns. */
async function renderSharedJsxComponent(name: string) {
  const route = await loadRoute(
    `import { createFileRoute } from '@tanstack/react-router'
import { see } from './see'
const ${name} = () => {
  see(${name})
  return 'hello'
}
export const Route = createFileRoute('/widget')({
  codeSplitGroupings: [['loader'], ['component']],
  loader: () => ${name},
  component: () => <${name} />,
})`,
    {
      routeId: '/widget',
      files: {
        'see.ts': `export const rendered: Array<unknown> = []
export const see = (value: unknown) => {
  rendered.push(value)
}
`,
      },
    },
  )
  await expectValidModules(route)
  expect([
    await route.isLazy('loader'),
    await route.isLazy('component'),
  ]).toEqual([true, true])
  return route.run<[string, boolean]>(`const html = await render('component')
const loaded = await (await load('loader'))()
const { rendered } = await app('see.ts')
return [html, rendered.length === 1 && rendered[0] === loaded]`)
}

// A tag not starting with an ASCII lowercase letter names a component (#8504).
it.each(['Widget', 'ÉWidget'])(
  'gives separate loader and component chunks the one JSX component %s',
  async (name) => {
    expect(await renderSharedJsxComponent(name)).toEqual(['hello', true])
  },
)

// main: `<_Widget />` is taken for an intrinsic element; the chunk declares
// its own copy.
it.each(['_Widget', '$Widget', 'éWidget'])(
  'gives separate loader and component chunks the one JSX component %s',
  async (name) => {
    expect(await renderSharedJsxComponent(name)).toEqual(['hello', true])
  },
)

// JSX text right after a closing fragment that starts with non-ASCII
// punctuation (yuku-toolchain/yuku#260).
it('splits a component whose JSX text after a fragment starts with an em dash', async () => {
  const route =
    await loadRoute(`${head}export const Route = createFileRoute('/')({
  component: () => <p><>first</> — second</p>,
})
`)
  await expectValidModules(route)
  expect(await route.renderLazy('component')).toEqual({
    lazy: true,
    html: '<p>first — second</p>',
  })
})
