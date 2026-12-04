/** Eager reads of module state something writes (SPEC G3, J2.4, J2.12). */
import { describe, expect, it } from 'vitest'
import { expectValidModules, head, loadRoute } from '../../route-app'

describe('eager reads of module state something writes', () => {
  // A declaration only the component reads runs when the chunk loads, after
  // the option values (no order rule between them).
  it('runs a declaration only the component reads after an impure option value', async () => {
    const route = await loadRoute(
      `${head}import { createStore, makeSchema } from './state'
const store = createStore()
function Page() { return <p>{store.get()}</p> }
export const Route = createFileRoute('/')({
  component: Page,
  validateSearch: makeSchema(),
})
`,
      {
        files: {
          'state.ts': `export const calls: Array<string> = []
export const createStore = () => {
  calls.push('createStore')
  return { get: () => calls.length }
}
export const makeSchema = () => {
  calls.push('makeSchema')
  return (search: unknown) => search
}
`,
        },
      },
    )
    await expectValidModules(route)
    expect(
      await route.run(`const html = await render('component')
return [html, (await app('state.ts')).calls]`),
    ).toEqual(['<p>2</p>', ['makeSchema', 'createStore']])
  })
})
