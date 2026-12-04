/**
 * Dev twin of ../code-splitter-copied-exports-state.test.ts (G13): in dev, the
 * chunk copies or imports an export as in a build, so state and identity agree.
 */
import { describe, expect, it } from 'vitest'
import { expectValidModules, head, loadRoute } from '../../route-app'
import {
  identity,
  moduleState,
} from '../code-splitter-copied-exports-state-cases'
import type { Case } from '../code-splitter-copied-exports-state-cases'

const suite = (title: string, cases: Array<Case & { dev?: string }>) =>
  describe(title, () => {
    for (const c of cases) {
      it(c.dev ?? c.name, async () => {
        const route = await loadRoute(`${head}${c.route}`, {
          filename: 'routes/index.tsx',
          files: {
            ...c.files,
            ...(c.reexports && {
              'importer.ts': `export * from './routes/index'\n`,
            }),
          },
        })
        await expectValidModules(route)
        // (before the script loads the component's chunk)
        expect(await route.isLazy('component')).toBe(true)
        expect(
          await route.run(
            `${c.reexports ? `const imported = await app('importer.ts')\n` : ''}${c.script}`,
          ),
        ).toEqual(c.expected)
      })
    }
  })

suite(
  'in dev, private module state behind exported functions the chunk imports',
  moduleState,
)
suite('in dev, identity of exported bindings the chunk imports', identity)
