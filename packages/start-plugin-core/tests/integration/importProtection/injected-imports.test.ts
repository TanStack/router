// An import another plugin's transform adds after Start's compiler read the module (an
// auto-import) is not judged, but a denied file it reaches is still that module's violation.
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { rejection } from '../../importProtection/start-apps'
import { importersIn } from './hosts'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { Plugin } from 'vite'
import type { StartBuildOptions } from '../../build-harness'

const files = {
  'src/db.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
  // plain JavaScript: a TypeScript transform would drop the added import of a name it never sees
  'src/inj.js': `export const read = () => secret()\n`,
  'src/entry.ts': `export { read } from './inj'\n`,
}

const injected = `import { secret } from './db.server'\n`
const isInjected = (id: string) => /[\\/]src[\\/]inj\.js$/.test(id)

const vitePlugin: Plugin = {
  name: 'test:add-import',
  transform(code, id) {
    return isInjected(id) ? `${injected}${code}` : null
  },
}

const rsbuildPlugin: RsbuildPlugin = {
  name: 'test:add-import',
  setup(api) {
    api.transform({ test: /[\\/]src[\\/]inj\.js$/ }, ({ code }) => ({
      code: `${injected}${code}`,
    }))
  },
}

const withPlugin = (
  bundler: (typeof startBundlers)[number],
): Pick<StartBuildOptions, 'viteConfig' | 'rsbuildConfig'> =>
  bundler === 'vite'
    ? { viteConfig: { plugins: [vitePlugin] } }
    : { rsbuildConfig: { plugins: [rsbuildPlugin] } }

const readScript = `${describeValuePrelude}
try {
  return describeValue(entry.read(), 'MARK_')
} catch (error) {
  return 'throws: ' + String(error)
}`

describe.each(startBundlers)('%s build', (bundler) => {
  test('the fixed app (the import written in the module, inside createServerOnlyFn) builds with the error behaviour, and the client has none of the file', async () => {
    const build = await buildStart({
      bundler,
      files: {
        ...files,
        'src/inj.js': `import { createServerOnlyFn } from '@tanstack/react-start'
import { secret } from './db.server'
export const read = createServerOnlyFn(() => secret())
`,
      },
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'error' } },
    })
    expect(build.client.where('MARK_SECRET')).toBe('nowhere')
  })

  test('mock: the client gets the mock, and the build reports the module the import was added to', async () => {
    const build = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
      ...withPlugin(bundler),
    })
    const { result } = await build.client.run(readScript)
    expect({
      read: result,
      reported: importersIn(build, 'client'),
    }).toEqual({ read: 'a safe mock', reported: ['src/inj.js'] })
  })

  test('error: the build fails at the module the import was added to', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files,
        entry: 'src/entry.ts',
        start: { importProtection: { behavior: 'error' } },
        ...withPlugin(bundler),
      }),
    )
    expect(importersIn(error, 'client')).toEqual(['src/inj.js'])
  })
})
