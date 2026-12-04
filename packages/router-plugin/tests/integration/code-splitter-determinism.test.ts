/**
 * Code splitting does not depend on where the project lives (SPEC G4): the
 * same app built in two directories, files written in another order, splits
 * and runs the same.
 */
import { expect, test } from 'vitest'
import { expectRelocatable } from '@tanstack/compiler-test-utils/determinism'
import { build, head, routeApp } from '../build-harness'
import type { Bundler } from '@tanstack/compiler-test-utils/build-harness'

const appFiles = routeApp(
  `${head}import { format } from '../format'
function Page() {
  return <p>{format('MARK_PAGE')}</p>
}
function Failure() {
  return <p>MARK_FAILURE</p>
}
export const Route = createFileRoute('/')({
  loader: () => 'MARK_DATA',
  errorComponent: Failure,
  component: Page,
})
`,
  {
    env: 'client',
    files: {
      'format.ts': 'export const format = (text: string) => `[${text}]`\n',
    },
  },
)

async function buildIn(bundler: Bundler, prefix: string) {
  const files = Object.entries(appFiles)
  const app = await build({
    bundler,
    env: 'client',
    prefix,
    files: Object.fromEntries(prefix === prefixes[1] ? files.reverse() : files),
  })
  const run = await app.run(`const data = await entry.Route.options.loader()
await entry.mount(entry.Route.options.component)
return data`)
  return {
    data: run.result,
    html: run.html,
    placement: {
      page: app.where('MARK_PAGE'),
      failure: app.where('MARK_FAILURE'),
      data: app.where('MARK_DATA'),
    },
  }
}

const prefixes = ['.determinism-a-', '.determinism-another-longer-directory-']

test.each(['vite', 'rspack', 'webpack'] as const)(
  'the same app built in two directories splits and runs the same (%s)',
  async (bundler) => {
    await expectRelocatable(prefixes, (prefix) => buildIn(bundler, prefix), {
      check: (observation) => {
        expect(observation.data).toBe('MARK_DATA')
        expect(observation.html).toContain('[MARK_PAGE]')
        expect(observation.placement.page).toBe('lazy')
        expect(observation.placement.failure).toBe('lazy')
      },
      portable: (observation) => observation,
    })
  },
)
