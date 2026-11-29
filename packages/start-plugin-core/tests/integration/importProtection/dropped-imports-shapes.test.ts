// An unused re-export of a denied module builds under `behavior: 'error'` whatever the module
// holds, with no report; nothing of the module ships or runs (SPEC J6.4).
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { barrelApp, outcome } from './dropped-imports-apps'

const exportAll = `export * from './users.server'\n`

describe.each(startBundlers)('%s build', (bundler) => {
  test.each<[string, Record<string, string>, string?]>([
    [
      'an unused re-export of a denied module holding a type-only re-export builds under behavior "error"',
      {
        'src/lib/db.ts': `;(globalThis as Record<string, unknown>).connected = 'MARK_DB'
export interface Row {
  id: string
}
`,
        'src/lib/users.server.ts': `export { type Row } from './db'
export const listUsers = () => 'MARK_SECRET'
`,
      },
    ],
    [
      'an unused re-export of a denied module importing JSON builds under behavior "error"',
      {
        'src/lib/palette.json': `{ "primary": "MARK_SECRET" }\n`,
        'src/lib/users.server.ts': `import palette from './palette.json'
export { palette }
export const listUsers = () => 'MARK_SECRET'
`,
      },
      `export { palette } from './users.server'\n`,
    ],
    // Effects the bundler keeps in the real module: the mock it drops runs nothing.
    [
      'an export * of a denied module with a template coercion the client uses nothing of builds, and nothing of it runs',
      {
        'src/lib/users.server.ts': `const o = {
  toString() {
    ;(globalThis as Record<string, unknown>).connected = 'MARK_DB'
    return ''
  },
}
const t = \`\${o}\`
export const listUsers = () => t + 'MARK_SECRET'
`,
      },
      exportAll,
    ],
    [
      'an export * of a denied module with a JSX member tag the client uses nothing of builds, and nothing of it runs',
      {
        'src/lib/db.tsx': `export const Card = () => {
  ;(globalThis as Record<string, unknown>).connected = 'MARK_DB'
  return null
}
`,
        'src/lib/users.server.tsx': `import * as db from './db'
const card = <db.Card />
export const listUsers = () => [card, 'MARK_SECRET']
`,
      },
      exportAll,
    ],
  ])('%s', async (_, denied, reexport) => {
    const build = await buildStart({
      bundler,
      files: barrelApp(denied, reexport),
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'error' } },
    })
    expect(await outcome(build)).toEqual({
      violations: [],
      shipped: [],
      read: 'client|none',
    })
  })
})
