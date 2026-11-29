/**
 * Assumption test: a bundler's chunk lists after linking tell whether a module is
 * in the output (undocumented; import protection's chunk-list readers, SPEC J6.4,
 * rely on it). A production mock carries its denied file's path, so it is in the
 * text exactly when its import was reported. No upstream issue.
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { importersIn } from './hosts'

/** The denied file of an importer: `src/lib/<name>.server.ts`. */
const deniedA = `export const a = () => 'MARK_A'
export const unused = 1
`

/** Used, unused, an effect, async; `unused-shared.ts`: an unused import of a file another importer uses. */
const files = {
  'src/lib/used.server.ts': deniedA,
  'src/lib/unused.server.ts': deniedA,
  'src/lib/lazy.server.ts': deniedA,
  'src/lib/lazy-unused.server.ts': deniedA,
  'src/lib/effect.server.ts': `;(globalThis as any).fx = 'MARK_FX'
export const fx = 1
`,
  'src/used.ts': `import { a } from './lib/used.server'
export const used = () => a()
`,
  'src/unused.ts': `import { unused } from './lib/unused.server'
export const notUsed = () => unused
`,
  'src/unused-shared.ts': `import { unused } from './lib/used.server'
export const notUsed = () => unused
`,
  'src/effect.ts': `import './lib/effect.server'
`,
  'src/lazy.ts': `import { a } from './lib/lazy.server'
export const lazy = () => a()
`,
  'src/lazy-unused.ts': `import { unused } from './lib/lazy-unused.server'
export const lazyNotUsed = () => unused
export const other = () => 'other'
`,
  'src/entry.ts': `import { used } from './used'
import './unused'
import './unused-shared'
import './effect'
export { used }
export const loadLazy = () => import('./lazy').then((m) => m.lazy())
export const loadOther = () => import('./lazy-unused').then((m) => m.other())
`,
}

/** The importers of a denied file of their own, told apart in the text. */
const importers = [
  'src/used.ts',
  'src/unused.ts',
  'src/effect.ts',
  'src/lazy.ts',
  'src/lazy-unused.ts',
]

/** The importer's denied file's path, quoted. */
const mockOf = (importer: string) =>
  new RegExp(
    `["'\`]${importer.replace(/^src\/(.*)\.ts$/, 'src/lib/$1.server.ts').replace(/[.]/g, '\\.')}["'\`]`,
  )

describe.each(startBundlers)('%s build', (bundler) => {
  test("a mock is in the output exactly when the bundler's graph says it survived", async () => {
    const build = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'mock', mockAccess: 'warn' } },
    })
    const reported = importersIn(build, 'client')
    const inText = importers.filter(
      (importer) => build.client.where(mockOf(importer)) !== 'nowhere',
    )
    const survived = ['src/effect.ts', 'src/lazy.ts', 'src/used.ts']
    expect({ reported, inText: inText.sort() }).toEqual({
      reported: survived,
      inText: survived,
    })
  })
})
