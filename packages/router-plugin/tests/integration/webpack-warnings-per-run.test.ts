/**
 * A webpack or Rspack watching prints a route file's compile warning once
 * (J2.19: one warning per file per run, a watching being one until it
 * closes); a watching opened again on the same compiler prints it again.
 */
import { writeFile } from 'node:fs/promises'
import { describe, expect, test } from 'vitest'
import { startWatchSession, until } from '../generator-watch-session'
import type { Build } from '../generator-watch-session'

// (an option whose value is an exported binding stays, with a warning)
const route = (
  mark: string,
) => `import { createFileRoute } from '@tanstack/react-router'
export function Page() {
  return '${mark}'
}
export const Route = createFileRoute('/')({ component: Page })
`

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test('a route file warning prints once per watching, and again in a watching opened after it closed', async () => {
    const session = await startWatchSession(bundler, {
      plugin: 'router',
      files: { 'routes/index.js': route('MARK_V1') },
      pluginOptions: () => ({ autoCodeSplitting: true }),
    })
    const index = session.file('routes/index.js')
    const warned = (build: Build) =>
      build.warnings.filter((warning) => warning.includes('index.js')).length
    /** Saves the route and waits for the build of it. */
    const save = async (mark: string) => {
      const before = session.builds.length
      await writeFile(index, route(mark))
      await until(
        () => session.builds.slice(before).some((build) => build.exports),
        () => `no build of ${mark}`,
      )
      return session.builds.at(-1)!
    }
    expect(warned(session.builds[0]!)).toBe(1)

    expect(warned(await save('MARK_V2'))).toBe(0)

    await session.reopen()
    expect(warned(await save('MARK_V3'))).toBe(1)
  })
})
