/**
 * Rsbuild dev with RSC on the persistent cache, edits made while stopped of
 * files both `ssr` and `rsc` hold: the restarted server restores each
 * module per environment and judges again what the edit made stale.
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import {
  environmentsFiles,
  expectPage,
  labelModule,
  recorder,
  summary,
} from './rsc-environments-app'
import { startRscRsbuildDevServer } from './rsc-serial'

const whereFiles = (marker: string) => ({
  'src/where/server.ts': `export const where = () => 'MARK_WHERE_SERVER_${marker}'\n`,
  'src/where/plain.ts': `export const where = () => 'MARK_WHERE_PLAIN_${marker}'\n`,
})

test('Rsbuild dev with RSC, restarted on the persistent cache after offline edits: each environment shows what both read and reports its denied import, as the edits remove and restore it', async () => {
  const { violations, start } = recorder('mock')
  let server = await startRscRsbuildDevServer({
    browser: true,
    start,
    config: { performance: { buildCache: true } },
    files: { ...environmentsFiles, ...whereFiles('A') },
  })
  const both = [
    'rsc server file label.ts -> ./secret.client',
    'ssr server file label.ts -> ./secret.client',
  ]
  /** The page shows `marker`'s labels, and what was reported since `since`. */
  const expectAt = async (
    checkpoint: string,
    marker: string,
    reported: Array<string>,
    since: number,
    exact = false,
  ) => {
    const html = await expectPage(
      server.url!,
      {
        route: exact
          ? `MARK_WHERE_PLAIN_${marker}`
          : expect.stringContaining(`MARK_WHERE_PLAIN_${marker}`),
        server: exact
          ? `MARK_WHERE_SERVER_${marker}`
          : expect.stringContaining(`MARK_WHERE_SERVER_${marker}`),
        boxes: 2,
      } as never,
      checkpoint,
    )
    if (!exact) {
      expect.soft(html, checkpoint).not.toContain('MARK_SECRET')
    }
    expect.soft(summary(violations.slice(since)), checkpoint).toEqual(reported)
  }
  const restartAfter = async (files: Record<string, string>) => {
    const since = violations.length
    await server.stop()
    for (const [file, content] of Object.entries(files)) {
      await writeFile(path.join(server.root, file), content)
    }
    server = await server.restart()
    return since
  }

  await expectAt(
    "a first start reports each environment's denied import",
    'A',
    both,
    0,
  )

  let since = await restartAfter(whereFiles('B'))
  expect(
    server.rebuiltBy.ssr,
    'the cache restored the modules the edit left alone',
  ).not.toContain('src/routes/__root.tsx')
  await expectAt(
    'an edit of what both environments read: each shows it, and each reports its denied import again',
    'B',
    both,
    since,
  )

  since = await restartAfter({ 'src/lib/label.ts': labelModule(false) })
  await expectAt(
    "an edit removing the denied import from the file of both: each environment's module is real, and nothing is reported",
    'B',
    [],
    since,
    true,
  )

  since = await restartAfter({ 'src/lib/label.ts': labelModule(true) })
  await expectAt(
    'an edit restoring it: each environment reports it again',
    'B',
    both,
    since,
  )
}, 240_000)
