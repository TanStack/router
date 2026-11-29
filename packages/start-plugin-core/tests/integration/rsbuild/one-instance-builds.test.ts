/**
 * One Rsbuild instance that builds, fails a build and builds again: the last
 * build's page links the client files that build emitted, with and without
 * RSC and the persistent cache.
 */
import { describe, expect, test } from 'vitest'
import { documentRootFile, routerFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildRscLinks } from '../../start-plugins'
import { rsbuildEntries } from '../route-css-cases'
import type { StartPluginOptions } from '../../start-plugins'

const timeout = 180_000

const index = (
  mark: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { label } from '../label'
export const Route = createFileRoute('/')({
  component: () => <p>{label}${mark}</p>,
})
`
const label = `export const label = 'MARK_LABEL'\n`
const brokenLabel = `import { missing } from './does-not-exist'\nexport const label = missing\n`

async function expectPage(url: string, text: string) {
  const response = await fetch(url)
  const html = (await response.text()).replace(/<!-- -->/g, '')
  expect(response.status).toBe(200)
  expect(html).toContain(text)
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)]
  expect(scripts).not.toEqual([])
  for (const [, src] of scripts) {
    expect((await fetch(new URL(src!, url))).status, src).toBe(200)
  }
}

describe('rsbuild: the client build the server publishes, on one Rsbuild instance', () => {
  test(
    'a failed build between two builds: the next build serves its own client files',
    async () => {
      const first = await buildStart({
        bundler: 'rsbuild',
        samePlugins: true,
        files: {
          ...rsbuildEntries,
          'src/routes/__root.tsx': documentRootFile,
          'src/label.ts': label,
          'src/routes/index.tsx': index('MARK_ONE'),
        },
      })
      await expect(
        first.rebuild({ 'src/label.ts': brokenLabel }),
      ).rejects.toThrow()
      const third = await first.rebuild({
        'src/label.ts': label,
        'src/routes/index.tsx': index('MARK_THREE'),
        'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: () => <p>MARK_ABOUT</p> })
`,
      })
      const { url } = await third.preview()
      await expectPage(url, 'MARK_THREE')
      expect((await fetch(new URL('/about', url))).status).toBe(200)
    },
    timeout,
  )

  // The persistent cache does not see a virtual-module write (web-infra-dev/rspack#16785).
  test(
    'with the persistent cache, an edited route built again: the page links the files that build emitted',
    async () => {
      const first = await buildStart({
        bundler: 'rsbuild',
        samePlugins: true,
        rsbuildConfig: { performance: { buildCache: true } },
        files: {
          ...rsbuildEntries,
          'src/routes/__root.tsx': documentRootFile,
          'src/label.ts': label,
          'src/routes/index.tsx': index('MARK_ONE'),
        },
      })
      const second = await first.rebuild({
        'src/routes/index.tsx': index('MARK_TWO'),
      })
      await expectPage((await second.preview()).url, 'MARK_TWO')
    },
    timeout,
  )

  test(
    'with RSC, a failed build between two builds: the next build serves its own client files',
    async () => {
      const rscEnabled: StartPluginOptions = { rsc: { enabled: true } }
      const first = await buildStart({
        bundler: 'rsbuild',
        samePlugins: true,
        entry: 'src/entry.ts',
        symlinks: rsbuildRscLinks(),
        start: rscEnabled,
        files: {
          'src/router.tsx': routerFile('@tanstack/react-router'),
          'src/routes/__root.tsx': documentRootFile,
          'src/label.ts': label,
          'src/routes/index.tsx': index('MARK_ONE'),
          'src/entry.ts': `export {}\n`,
        },
      })
      await expect(
        first.rebuild({ 'src/label.ts': brokenLabel }),
      ).rejects.toThrow()
      const third = await first.rebuild({
        'src/label.ts': label,
        'src/routes/index.tsx': index('MARK_THREE'),
      })
      await expectPage((await third.preview()).url, 'MARK_LABELMARK_THREE')
    },
    timeout,
  )
})
