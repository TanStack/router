/**
 * The import protection error of a build points at the app's source. Vite
 * generates no source maps for TypeScript and JSX while `build.sourcemap` is
 * off (the default), and the error then showed the compiled code and a line
 * of it.
 */
import { stripVTControlCharacters } from 'node:util'
import { expect, test } from 'vitest'
import { appFiles, buildStartApp, createStartApp } from './start-app'
import type { Plugin } from 'vite'

const indexRoute = `import { createFileRoute } from '@tanstack/react-router'
import { leak } from '../leak'

export const Route = createFileRoute('/')({ component: () => <p>{leak()}</p> })
`

/** The error of a build with `files`, which import `src/secret.server.tsx`. */
async function buildError(
  files: Record<string, string>,
  vitePlugins?: Array<Plugin>,
) {
  const app = await createStartApp(
    appFiles({
      'src/secret.server.tsx': `export const getSecret = () => 'secret'
export const Secret = () => <b>{getSecret()}</b>
`,
      'src/routes/index.tsx': indexRoute,
      ...files,
    }),
  )
  return buildStartApp(app, 'vite', {}, vitePlugins).then(
    () => 'the build succeeded',
    (error: Error) => stripVTControlCharacters(error.message),
  )
}

// Comes right before the reported usage. Only the source has the comment.
const leakMarker = '/* LEAK */ '

test.each([
  {
    name: 'a TypeScript module',
    file: 'src/leak.ts',
    code: `interface Options {
  upper: boolean
}

import { getSecret } from './secret.server'

export function leak(options?: Options): string {
  const value = /* LEAK */ getSecret()
  return options?.upper ? value.toUpperCase() : value
}
`,
  },
  {
    name: 'a route component',
    file: 'src/routes/index.tsx',
    code: `import { createFileRoute } from '@tanstack/react-router'
import { getSecret } from '../secret.server'

interface Props {
  title: string
}

export const Route = createFileRoute('/')({ component: Home })

function Title(props: Props) {
  return <h1>{props.title}</h1>
}

function Home() {
  return (
    <main>
      <Title title={/* LEAK */ getSecret()} />
    </main>
  )
}
`,
  },
  {
    name: 'a module that also uses the import in a server function',
    file: 'src/leak.ts',
    code: `import { createServerFn } from '@tanstack/react-start'
import { getSecret } from './secret.server'

export const secretFn = createServerFn().handler(async () => {
  return getSecret()
})

export function leak(): string {
  return /* LEAK */ getSecret()
}
`,
  },
  {
    name: 'a module that also has the dynamic import in a server function',
    file: 'src/leak.ts',
    code: `import { createServerFn } from '@tanstack/react-start'

export const secretFn = createServerFn().handler(async () => {
  const { getSecret } = await import('./secret.server')
  return getSecret()
})

export function leak(): string {
  void import(/* LEAK */ './secret.server').then((m) => m.getSecret())
  return ''
}
`,
  },
  {
    name: 'a route that also uses the import in a server handler',
    file: 'src/routes/index.tsx',
    code: `import { createFileRoute } from '@tanstack/react-router'
import { getSecret } from '../secret.server'

export const Route = createFileRoute('/')({
  server: {
    handlers: {
      GET: () => new Response(getSecret()),
    },
  },
  component: Home,
})

function Home() {
  return <p>{/* LEAK */ getSecret()}</p>
}
`,
  },
  {
    name: 'a module that first names the import in a type',
    file: 'src/leak.ts',
    code: `import { getSecret } from './secret.server'

type GetSecret = typeof getSecret

export function leak(): string {
  const read: GetSecret = /* LEAK */ getSecret
  return read()
}
`,
  },
  {
    name: 'a JSX tag',
    file: 'src/routes/index.tsx',
    code: `import { createFileRoute } from '@tanstack/react-router'
import { Secret } from '../secret.server'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <main>
      </* LEAK */ Secret />
    </main>
  )
}
`,
  },
])(
  'a build without source maps reports the source location in $name',
  async ({ file, code }) => {
    const message = await buildError({ [file]: code })
    const before = code.slice(0, code.indexOf(leakMarker) + leakMarker.length)
    const line = before.split('\n').length
    const column = before.length - before.lastIndexOf('\n')
    expect(message).toContain(`Importer: ${file}:${line}:${column}\n`)
    expect(message).toContain(` ${line} | ${code.split('\n')[line - 1]}\n`)
  },
  60_000,
)

test('a build reports a module whose syntax only a later plugin compiles', async () => {
  const message = await buildError(
    {
      'src/leak.ts': `import { getSecret } from './secret.server'

export const leak = (): string => getSecret() |> trim
`,
    },
    [
      {
        name: 'pipeline-operator',
        enforce: 'pre',
        transform: (code) => code.replace('getSecret() |> trim', 'getSecret()'),
      },
    ],
  )
  expect(message).toContain('[import-protection] Import denied')
  expect(message).toContain('Importer: src/leak.ts\n')
}, 60_000)
