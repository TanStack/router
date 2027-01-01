/**
 * The import protection error of a build points at the app's source. Vite
 * generates no source maps for TypeScript and JSX while `build.sourcemap` is
 * off (the default), and the error then showed the compiled code and a line
 * of it.
 */
import { stripVTControlCharacters } from 'node:util'
import { expect, test } from 'vitest'
import { appFiles, buildStartApp, createStartApp } from './start-app'

const indexRoute = `import { createFileRoute } from '@tanstack/react-router'
import { leak } from '../leak'

export const Route = createFileRoute('/')({ component: () => <p>{leak()}</p> })
`

// `LEAK` marks the reported usage, in a comment: only the source has it.
test.each([
  {
    name: 'a TypeScript module',
    file: 'src/leak.ts',
    code: `interface Options {
  upper: boolean
}

import { getSecret } from './secret.server'

export function leak(options?: Options): string {
  const value = getSecret() // LEAK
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
      <Title title={getSecret() /* LEAK */} />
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
  return getSecret() // LEAK
}
`,
  },
])(
  'a build without source maps reports the source location in $name',
  async ({ file, code }) => {
    const app = await createStartApp(
      appFiles({
        'src/secret.server.ts': `export const getSecret = () => 'secret'\n`,
        'src/routes/index.tsx': indexRoute,
        [file]: code,
      }),
    )
    const lines = code.split('\n')
    const line = lines.findIndex((text) => text.includes('LEAK'))
    const column = lines[line]!.indexOf('getSecret(')

    const message = await buildStartApp(app, 'vite').then(
      () => 'the build succeeded',
      (error: Error) => stripVTControlCharacters(error.message),
    )
    expect(message).toContain(`Importer: ${file}:${line + 1}:${column + 1}\n`)
    expect(message).toContain(` ${line + 1} | ${lines[line]}\n`)
  },
  60_000,
)
