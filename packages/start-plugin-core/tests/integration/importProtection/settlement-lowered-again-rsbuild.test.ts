/**
 * Rsbuild (RSC off) serves what a fresh build serves when one settlement
 * lowers the same denied file twice: a module that leaves the compilation and
 * comes back is a new module with a new guess (SPEC J6.7). `low.client.ts`
 * leaves with `a.client.ts`'s imports and comes back through exempt
 * `ghost.ts`'s dropped import (`if (false)`), guessed real.
 */
import { describe, expect, test } from 'vitest'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { buildStart } from '../../build-start'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import { violationRecorder } from '../../importProtection/start-apps'
import { documentRoot, mocked, reported, routerModule, texts } from './hosts'

/** What `describeValue` renders for a mock (SPEC §5.18). */
const mock = 'a safe mock'

/** A checked context reading `<name>.client.ts`. */
const pattern = (
  name: string,
) => `const files = import.meta.webpackContext('./', {
  recursive: false,
  regExp: /^\\.\\/${name}\\.client\\.ts$/,
})
export const read = () => files('./${name}.client.ts').value()
`

const grant = (name: string) => `import { value } from './${name}.client'
export const read = () => String(value())
`

/** Renders `<tag> <first> / <second>` on the server. */
const route = (
  tag: string,
  first: string,
  second: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { read } from '../${first}'
import { read as second } from '../${second}'
${describeValuePrelude}
const label = createIsomorphicFn()
  .server(() => '${tag} ' + describeValue(read(), 'REAL') + ' / ' + describeValue(second(), 'REAL'))
  .client(() => 'client control')
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main data-testid="label">{label()}</main>
}
`

const app = {
  'src/router.ts': routerModule,
  'src/routes/__root.tsx': documentRoot,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
  'src/a.client.ts': `import { read } from './grantLow'
export const value = () => 'A:' + String(read())
`,
  'src/b.client.ts': `import { read } from './grantC'
export const value = () => 'B:' + String(read())
`,
  'src/c.client.ts': `import { read } from './ghost'
export const value = () => 'C:' + String(read())
`,
  'src/low.client.ts': `export const value = () => 'LOW_REAL'\n`,
  'src/grantA.ts': grant('a'),
  'src/grantB.ts': grant('b'),
  'src/grantC.ts': grant('c'),
  'src/grantLow.ts': grant('low'),
  'src/ghost.ts': `import { read as viaPattern } from './pattern'
if (false) import('./low.client')
${describeValuePrelude}
export const read = () => describeValue(viaPattern(), 'LOW_REAL')
`,
  'src/pattern.ts': pattern('low'),
  'src/readA.ts': pattern('a'),
  'src/guessA.ts': `import { read as viaPattern } from './readA'
if (false) import('./a.client')
export const read = () => viaPattern()
`,
}

const cold = {
  ...app,
  'src/routes/index.tsx': route('SWITCH', 'guessA', 'grantB'),
}

const coldNoDead = {
  ...cold,
  'src/ghost.ts': `import { read as viaPattern } from './pattern'
${describeValuePrelude}
export const read = () => describeValue(viaPattern(), 'LOW_REAL')
`,
}

const clean = {
  ...app,
  'src/routes/index.tsx': route('LIVE', 'grantA', 'grantLow'),
}

const importProtection = {
  behavior: 'mock' as const,
  mockAccess: 'off' as const,
  exclude: ['**/grant*.ts', '**/ghost.ts', '**/guessA.ts'],
}

const environments = {
  ssr: {
    tools: {
      rspack: {
        module: {
          rules: [
            { test: /(guessA|a\.client)\.ts$/, layer: 'one' },
            { test: /b\.client\.ts$/, layer: 'two' },
            { test: /c\.client\.ts$/, layer: 'three' },
            { test: /(ghost|grantLow|low\.client)\.ts$/, layer: 'common' },
          ],
        },
      },
    },
  },
}

const contexts = [
  { importer: 'src/a.client.ts', specifier: 'src/a.client.ts' },
  { importer: 'src/low.client.ts', specifier: 'src/low.client.ts' },
]

const build = (
  files: Record<string, string>,
  watchEdits?: Record<string, string>,
) =>
  buildStart({
    bundler: 'rsbuild',
    files,
    entry: 'src/entry.ts',
    rsbuildConfig: { environments },
    start: { importProtection } as never,
    ...(watchEdits && { watchEdits }),
  })

async function served(built: Awaited<ReturnType<typeof build>>) {
  const { url } = await built.preview()
  const response = await fetch(new URL('/', url))
  return {
    status: response.status,
    label: texts(await response.text(), 'label'),
    reported: reported(built),
  }
}

describe('Rsbuild build, a denied file the settlement lowers, which comes back guessed real', () => {
  test.each([
    { fixture: 'the dropped import', files: cold },
    { fixture: 'no dropped import (control)', files: coldNoDead },
  ])(
    '$fixture: the build serves both contexts their mock',
    async ({ files }) => {
      expect(await served(await build(files))).toEqual({
        status: 200,
        label: [`SWITCH ${mock} / B:C:${mock}`],
        reported: contexts,
      })
    },
  )
})

describe('rsbuild build --watch, an edit after which the settlement lowers a denied file twice', () => {
  test('the rebuild serves what a fresh build serves', async () => {
    const built = await build(clean, {
      'src/routes/index.tsx': route('SWITCH', 'readA', 'grantB'),
    })
    expect(await served(built)).toEqual({
      status: 200,
      label: [`SWITCH ${mock} / B:C:${mock}`],
      reported: contexts,
    })
  })
})

describe('Rsbuild dev, a denied file the settlement lowers twice', () => {
  async function start(files: Record<string, string>) {
    const recorder = violationRecorder(importProtection)
    const server = await startRsbuildStartDevServer({
      browser: true,
      config: { tools: { htmlPlugin: false }, environments },
      start: { importProtection: recorder.importProtection },
      files,
    })
    const page = async (since: number) => {
      const response = await fetch(new URL('/', server.url))
      return {
        status: response.status,
        label: texts(await response.text(), 'label'),
        errors: reportedErrors(server, since),
        reported: mocked({ root: server.root, ...recorder }),
      }
    }
    return { server, page }
  }

  test('cold: the first load serves both contexts their mock, no error', async () => {
    const { page } = await start(cold)
    expect(await page(0)).toEqual({
      status: 200,
      label: [`SWITCH ${mock} / B:C:${mock}`],
      errors: [],
      reported: ['src/a.client.ts', 'src/low.client.ts'],
    })
  })

  test('clean: after the switch and a touch, the page is what a fresh server serves, no error', async () => {
    const { server, page } = await start(clean)
    expect(await page(0)).toEqual({
      status: 200,
      label: ['LIVE A:LOW_REAL / LOW_REAL'],
      errors: [],
      reported: [],
    })
    for (const tag of ['SWITCH', 'TOUCH']) {
      const since = server.diagnostics.length
      await server.edit({
        'src/routes/index.tsx': route(tag, 'readA', 'grantB'),
      })
      expect({ tag, ...(await page(since)) }).toEqual({
        tag,
        status: 200,
        label: [`${tag} ${mock} / B:C:${mock}`],
        errors: [],
        reported: ['src/a.client.ts', 'src/low.client.ts'],
      })
    }
  })
})
