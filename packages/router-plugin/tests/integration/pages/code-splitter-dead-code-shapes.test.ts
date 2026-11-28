/**
 * An option removed from the route module (split, J2.5, or `deleteNodes`, J2.14)
 * takes with it what only it used, whatever the shape in between (G16); kept
 * code keeps what it reads.
 */
import { describe, expect, it } from 'vitest'
import {
  deadCodeShapes,
  depSource,
  recordFile,
  shapeSetup,
} from '@tanstack/compiler-test-utils/dead-code-shapes'
import { expectValidModules, head, loadRoute } from '../../route-app'
import type { RouteAppOptions } from '../../route-app'

interface Removal {
  name: string
  /** The route options around `root`, the expression the removed option returns. */
  options: (root: string) => string
  routeOptions?: RouteAppOptions
  /** The page script that gives what the removed option gives, and its value. */
  check: (expected: unknown) => { script: string; expected: unknown }
  /** A class the removed code reads stays (R163). */
  keepsClasses?: true
}

const removals: Array<Removal> = [
  {
    name: 'a split component',
    options: (root) => `component: () => <p>{${root}}</p>,`,
    keepsClasses: true,
    check: (expected) => ({
      script: `return render('component')`,
      expected: `<p>${expected}</p>`,
    }),
  },
  {
    // Start's client configuration (SPEC §1.1)
    name: 'server handlers deleteNodes removes',
    options: (
      root,
    ) => `server: { handlers: { GET: () => new Response(String(${root})) } },
component: () => <p>page</p>,`,
    routeOptions: { deleteNodes: ['server'] },
    check: () => ({
      script: `return ['server' in options, await render('component')]`,
      expected: [false, '<p>page</p>'],
    }),
  },
]

describe.each(removals)('$name', (removal) => {
  for (const shape of deadCodeShapes) {
    it(`takes with it what only it uses through ${shape.name}`, async () => {
      // A kept loader reads the shared declaration (it stays in the route module)
      const loader = shape.kept
        ? `loader: () => ${shape.kept.expression},\n`
        : ''
      const route = await loadRoute(
        `${head}${shapeSetup(shape, './dep')}
export const Route = createFileRoute('/')({
${loader}${removal.options(shape.root)}
})
`,
        {
          ...removal.routeOptions,
          files: { 'dep.ts': depSource, ...recordFile },
        },
      )
      await expectValidModules(route)
      const { script, expected } = removal.check(shape.expected)
      expect(await route.run(script)).toEqual(expected)
      if (shape.kept) {
        expect(await route.run(`return options.loader()`)).toEqual(
          shape.kept.expected,
        )
      } else if (removal.keepsClasses && shape.declaresClass) {
        // a class split code reads stays, with what it reads, as on `main`
        expect(await route.requested()).toContain('/dep.ts')
      } else {
        expect(await route.requested()).not.toContain('/dep.ts')
      }
    })
  }
})
