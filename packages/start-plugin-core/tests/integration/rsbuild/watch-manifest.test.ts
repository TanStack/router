/**
 * Start's Rsbuild `build --watch`, the server's Start manifest after a
 * rebuild: it is built again from the client build of the same rebuild, so
 * the page links the files that rebuild emitted (rule 3 of the Rsbuild host:
 * a generated module is as current as the content it was built from).
 */
import { describe, expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { buildStart } from '../../build-start'
import { rsbuildEntries } from '../route-css-cases'

describe('rsbuild build --watch: the manifest after a rebuild', () => {
  const routes = {
    ...rsbuildEntries,
    'src/routes/__root.tsx': documentRootFile,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => <p>MARK_FIRST</p>,
})
`,
  }
  test('a watch rebuild after an edit: the page links the client files it emitted', async () => {
    const watched = await buildStart({
      bundler: 'rsbuild',
      files: routes,
      watchEdits: [
        {
          edits: {
            'src/routes/index.tsx': routes['src/routes/index.tsx'].replace(
              'MARK_FIRST',
              'MARK_EDITED',
            ),
          },
        },
      ],
    })
    const { url } = await watched.preview()
    const html = await (await fetch(url)).text()
    const statuses: Record<string, number> = {}
    for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
      statuses[src!] = (await fetch(new URL(src!, url))).status
    }
    expect(Object.keys(statuses)).not.toEqual([])
    expect(
      Object.entries(statuses).filter(([, status]) => status !== 200),
    ).toEqual([])
  })
})
