/**
 * A `codeSplitGroupings` edit moving the component to another chunk, or out of the split and back, with body
 * edits: every save shows (SPEC J3.2, J3.3). React and Vue in place; Solid reloads on a move (solid-refresh stops
 * patching a module that lost a component, solid-refresh#88). main on Solid went stale from the move on.
 */
import { describe } from 'vitest'
import { it } from '../test'

type Target = 'react' | 'solid' | 'vue'

const route = (target: Target, groupings: string, version: number) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
  codeSplitGroupings: ${groupings},
  loader: () => 'data',
  component: Page,
})
function Page() {
  return <p>page v${version}</p>
}
`

const apart = `[['loader'], ['component']]`

describe.each([
  { bundler: 'vite', target: 'react' },
  { bundler: 'vite', target: 'solid' },
  { bundler: 'vite', target: 'vue' },
  { bundler: 'rsbuild', target: 'react' },
  { bundler: 'rsbuild', target: 'solid' },
  { bundler: 'rsbuild', target: 'vue' },
] as const)('$bundler: a $target app', ({ bundler, target }) => {
  it.for([
    { name: 'to the loader chunk', moved: `[['loader', 'component']]` },
    { name: 'out of the split', moved: `[]` },
  ])(
    'the component moves $name and back, each move and the next save editing its body',
    async ({ moved }, { expect, openRouteHmrPage }) => {
      const app = await openRouteHmrPage({
        bundler,
        target,
        files: { 'routes/index.tsx': route(target, apart, 1) },
        ready: 'page v1',
      })
      const saves: Array<[groupings: string, move: boolean]> = [
        [moved, true],
        [moved, false],
        [apart, true],
        [apart, false],
        [moved, true],
        [moved, false],
      ]
      for (const [i, [groupings, move]] of saves.entries()) {
        const v = i + 2
        expect(
          await app.edit(
            { 'routes/index.tsx': route(target, groupings, v) },
            `page v${v}`,
          ),
          `save v${v}`,
        ).toEqual({ reloaded: move && target === 'solid', errors: [] })
      }
    },
  )
})
