/**
 * The same route splits and runs the same under any project root (SPEC G4:
 * semantics, not bytes).
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { expectRelocatable } from '@tanstack/compiler-test-utils/determinism'
import { head, loadRoute } from '../../route-app'

const route = `${head}import { format } from './format'
const prefix = 'MARK'
function Page() {
  return <p>{format(prefix + ' page')}</p>
}
function Failure() {
  return <p>{prefix} failure</p>
}
export const Route = createFileRoute('/')({
  loader: () => prefix + ' data',
  errorComponent: Failure,
  component: Page,
})
`

const rootsDir = path.join(import.meta.dirname, '.relocation-roots')

const roots: Record<string, string> = {
  reference: import.meta.dirname,
  'another root': path.join(rootsDir, 'srv/apps/project/src'),
  'a deeper root': path.join(
    rootsDir,
    'home/user/work/some/deep/monorepo/apps/web/src',
  ),
}

async function serveUnder(name: string) {
  const dir = roots[name]!
  const loaded = await loadRoute(route, {
    dir,
    fresh: true,
    files: {
      'format.ts': `export const format = (text: string) => \`[\${text}]\`\n`,
    },
  })
  return {
    groups: await loaded.groups(),
    rendered: await loaded.run(`return [
  await (await load('loader'))(),
  await render('component'),
  await render('errorComponent'),
]`),
  }
}

const reference = {
  groups: [['component'], ['errorComponent']],
  rendered: ['MARK data', '<p>[MARK page]</p>', '<p>MARK failure</p>'],
}

describe('a route served under', () => {
  test.each(['another root', 'a deeper root'])(
    '%s splits and runs as under the reference root',
    async (name) => {
      await expectRelocatable(['reference', name], serveUnder, {
        check: (observation) => expect(observation).toEqual(reference),
        portable: (observation) => observation,
      })
    },
  )
})
