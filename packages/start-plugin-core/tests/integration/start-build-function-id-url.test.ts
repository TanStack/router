/**
 * A server fn's id is one path segment of its URL (SPEC J4.4): an id the URL
 * cannot carry whole (or `__proto__`, the manifest's object literal's
 * prototype) fails the build naming the file, one with other reserved
 * ASCII characters builds with a deprecation warning, and one of unreserved
 * characters and `$` builds silently.
 */
import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import {
  expectDiagnostic,
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  StartBuildError,
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'

const refused: Record<string, string> = {
  'src/slash.ts': 'users/get',
  'src/hash.ts': 'users#get',
  'src/query.ts': 'users?get',
  'src/quote.ts': 'users"get',
  'src/backslash.ts': 'users\\get',
  'src/space.ts': 'users get',
  'src/control.ts': 'users\u0007get',
  'src/non-ascii.ts': 'utilisateurs-é',
  'src/dot.ts': '..',
  'src/proto.ts': '__proto__',
  'src/decoded.ts': 'users%41get',
  'src/lowercase.ts': 'x%c3%a9',
  'src/encoded-dot.ts': '%2E',
  'src/malformed.ts': 'users%zz',
}

const deprecated: Record<string, string> = {
  'src/percent.ts': 'users%2Fget',
  'src/encoded-space.ts': 'users%20get',
  'src/colon.ts': 'users:get',
  'src/apostrophe.ts': "users'get",
  'src/plus.ts': 'users+get',
  'src/at.ts': 'users@get',
  'src/pipe.ts': 'users|get',
  'src/brackets.ts': 'users[get]',
}

const fine = { 'src/fine.ts': 'Users-get.v1_~$' }

const fnModule = (file: string) =>
  `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => ${JSON.stringify(file)})
`

function app(ids: Record<string, string>) {
  const files: Record<string, string> = {}
  const entry: Array<string> = []
  Object.keys(ids).forEach((file, index) => {
    files[file] = fnModule(file)
    entry.push(
      `export { fn as fn${index} } from './${file.slice('src/'.length, -'.ts'.length)}'`,
    )
  })
  files['src/client-entry.ts'] = `${entry.join('\n')}\n`
  files['src/ssr-entry.ts'] = `${entry.join('\n')}\n${callByIdExports}`
  return {
    files,
    entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    start: {
      serverFns: {
        generateFunctionId: ({ filename }: { filename: string }) =>
          ids[Object.keys(ids).find((file) => filename.endsWith(file)) ?? ''],
      },
    },
  }
}

describe.each(startBundlers)('%s build', (bundler) => {
  test('an id the URL never carried whole, or __proto__, fails the build, naming the file', async () => {
    const ids = { ...refused, ...deprecated, ...fine }
    const outcome = await buildStart({ bundler, ...app(ids) }).then(
      () => ({ built: true as const }),
      (error: unknown) => {
        if (!(error instanceof StartBuildError)) {
          throw error
        }
        return { built: false as const, error }
      },
    )
    if (outcome.built) {
      expect.fail('the build succeeded')
    }
    const { diagnostics, root } = outcome.error
    for (const file of Object.keys(ids)) {
      if (file in refused) {
        expectDiagnostic(diagnostics, { severity: 'error', file, root })
      } else {
        expectNoDiagnostic(
          diagnostics,
          { severity: 'error', file, root },
          `errors naming ${file}`,
        )
      }
    }
  })

  test('a deprecated id builds with a warning naming the file, and reaches its handler', async () => {
    const ids = { ...deprecated, ...fine }
    const { client, ssr, diagnostics, root } = await buildStart({
      bundler,
      ...app(ids),
    })
    for (const file of Object.keys(ids)) {
      const warnings = findDiagnostics(diagnostics, {
        severity: 'warning',
        file,
        root,
      })
      expect(warnings.length > 0, `a warning naming ${file}`).toBe(
        file in deprecated,
      )
    }
    const urls = (
      await client.run(
        `return [${Object.keys(ids).map((_, index) => `entry.fn${index}.url`)}]`,
      )
    ).result as Array<string>
    expect(
      (
        await ssr.run(
          `${callByIdPrelude}const called = []
for (const url of ${JSON.stringify(urls)}) {
  const id = serverFnId(url)
  called.push([id, await callById(id)])
}
return called`,
        )
      ).result,
    ).toEqual(Object.entries(ids).map(([file, id]) => [id, file]))
  })

  test.each([
    {
      name: 'an id embedding filename fails the build, naming the file',
      id: ({ filename, functionName }: IdInput) =>
        `${filename}--${functionName}`,
      builds: false,
    },
    {
      name: 'that id hashed builds and reaches its handler',
      id: ({ filename, functionName }: IdInput) =>
        createHash('sha1').update(`${filename}--${functionName}`).digest('hex'),
      builds: true,
    },
  ])('$name', async ({ id, builds }) => {
    const files = app({ 'src/named.ts': 'unused' })
    const built = await buildStart({
      bundler,
      ...files,
      start: { serverFns: { generateFunctionId: id } },
    }).then(
      (build) => build,
      (error: unknown) => {
        if (!(error instanceof StartBuildError)) {
          throw error
        }
        return error
      },
    )
    if (!builds) {
      expect(built).toBeInstanceOf(StartBuildError)
      expectDiagnostic((built as StartBuildError).diagnostics, {
        severity: 'error',
        file: 'src/named.ts',
        root: (built as StartBuildError).root,
      })
      return
    }
    if (built instanceof StartBuildError) {
      throw built
    }
    const url = (await built.client.run(`return entry.fn0.url`)).result
    expect(
      (
        await built.ssr.run(
          `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
        )
      ).result,
    ).toBe('src/named.ts')
  })
})

interface IdInput {
  filename: string
  functionName: string
}
