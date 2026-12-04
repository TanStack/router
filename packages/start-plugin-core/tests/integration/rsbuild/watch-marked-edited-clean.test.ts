// Rsbuild `build --watch`: a server-only marked module edited clean leaves no import-protection report (rule 1 of the Rsbuild host).
import { describe, expect, test } from 'vitest'
import { documentRootFile } from '../../request-probe'
import { callByIdExports } from '../../build-harness'
import { buildStart } from '../../build-start'
import { appManifest, installPackage } from '../../package-layouts'
import { rsbuildEntries } from '../route-css-cases'

describe('rsbuild build --watch: a marked app file edited clean', () => {
  test('the marker is removed in a watch rebuild: no import-protection report', async () => {
    const watched = await buildStart({
      bundler: 'rsbuild',
      start: { importProtection: { behavior: 'mock' } },
      files: {
        ...rsbuildEntries,
        'src/routes/__root.tsx': documentRootFile,
        'src/secret.ts': `import '@tanstack/react-start/server-only'\nexport const secret = 'MARK_SECRET'\n`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../secret'
export const Route = createFileRoute('/')({
  component: () => <p>{secret}</p>,
})
`,
      },
      watchEdits: [
        {
          edits: { 'src/secret.ts': `export const secret = 'MARK_CLEAN'\n` },
        },
      ],
    })
    expect(watched.violations).toEqual([])
    expect(
      watched.diagnostics.filter(
        (d) => d.severity !== 'info' && JSON.stringify(d).includes('secret.ts'),
      ),
    ).toEqual([])
  })
})

const markedLib = installPackage('npm', {
  name: 'marked-lib',
  files: {
    'a.js': `import '@tanstack/react-start/server-only'\nexport const a = 'MARK_LIB_SERVER'\n`,
    'index.js': `export { a } from './a.js'\n`,
  },
})

describe('rsbuild build --watch: a marked package module edited clean', () => {
  // A watched, unmanaged package; the compiler no longer reads the clean module.
  test('the marker is removed in a watch rebuild: no violation is reported for the clean module', async () => {
    const watched = await buildStart({
      bundler: 'rsbuild',
      start: { importProtection: { behavior: 'mock' } },
      files: {
        ...markedLib.files,
        'src/entry.ts': `export { a } from 'marked-lib/index.js'\n`,
        'src/ssr-entry.ts': `export { a } from 'marked-lib/index.js'\n${callByIdExports}`,
      },
      packageJson: appManifest([markedLib]),
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
      rsbuildConfig: {
        tools: {
          rspack: (config: { watchOptions?: object; snapshot?: object }) => {
            config.watchOptions = {
              ...config.watchOptions,
              ignored: /[\\/](?:\.git|node_modules[\\/](?!marked-lib[\\/]))/,
            }
            config.snapshot = { ...config.snapshot, managedPaths: [] }
          },
        },
      },
      watchEdits: [
        {
          edits: {
            [`${markedLib.directory}/a.js`]: `export const a = 'MARK_LIB_CLEAN'\n`,
          },
        },
      ],
    })
    expect(watched.violations).toEqual([])
    expect(
      watched.diagnostics.filter(
        (d) =>
          d.severity !== 'info' && JSON.stringify(d).includes('marked-lib'),
      ),
    ).toEqual([])
    expect(
      watched.client.locate('MARK_LIB_CLEAN').eager.length,
    ).toBeGreaterThan(0)
  })
})
