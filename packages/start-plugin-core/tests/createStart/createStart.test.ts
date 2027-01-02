import { describe, expect, test } from 'vitest'
import { getTransformCodeFilterForEnv } from '../../src/start-compiler/config'
import {
  createStartCompiler,
  matchesCodeFilters,
} from '../../src/start-compiler/host'
import { formatSnapshot } from '../format-snapshot'

async function compile(env: 'client' | 'server', code: string) {
  expect(matchesCodeFilters(code, getTransformCodeFilterForEnv(env))).toBe(
    env === 'client',
  )
  const compiler = createStartCompiler({
    env,
    envName: env === 'client' ? 'client' : 'ssr',
    root: '/test',
    framework: 'react',
    providerEnvName: 'ssr',
    mode: 'build',
    getKnownServerFns: () => ({}),
    loadModule: async () => {},
    resolveId: (id) => Promise.resolve(id),
  })
  const result = await compiler.compile({ code, id: 'start.ts' })
  return result && (await formatSnapshot(result.code, 'start.ts'))
}

describe('createStart requestMiddleware', () => {
  const inline = `
import { createStart } from '@tanstack/react-start'
import { authMiddleware } from './auth.server'
import { traceRequestMiddleware } from './otel.server'
import { logMiddleware } from './log'
import { adapter } from './adapter'

export const startInstance = createStart(() => ({
  requestMiddleware: [traceRequestMiddleware('auth', authMiddleware)],
  functionMiddleware: [logMiddleware],
  serializationAdapters: [adapter],
  defaultSsr: false,
}))
`

  test('is removed with its imports and wrapper calls on the client', async () => {
    expect(await compile('client', inline)).toMatchInlineSnapshot(`
      "import { createStart } from '@tanstack/react-start'
      import { logMiddleware } from './log'
      import { adapter } from './adapter'
      export const startInstance = createStart(() => ({
        functionMiddleware: [logMiddleware],
        serializationAdapters: [adapter],
        defaultSsr: false,
      }))
      "
    `)
  })

  test('is kept on the server', async () => {
    expect(await compile('server', inline)).toBeNull()
  })

  test('is removed from a shorthand property along with its local declaration', async () => {
    expect(
      await compile(
        'client',
        `
import * as Start from '@tanstack/react-start'
import { authMiddleware } from './auth.server'
import { traceRequestMiddleware } from './otel.server'
import { logMiddleware } from './log'

const requestMiddleware = [traceRequestMiddleware('auth', authMiddleware)]

export const startInstance = Start.createStart(async () => {
  const functionMiddleware = [logMiddleware]
  return { requestMiddleware, functionMiddleware }
})
`,
      ),
    ).toMatchInlineSnapshot(`
      "import * as Start from '@tanstack/react-start'
      import { logMiddleware } from './log'
      export const startInstance = Start.createStart(async () => {
        const functionMiddleware = [logMiddleware]
        return { functionMiddleware }
      })
      "
    `)
  })

  test('is kept when a namespace member is computed', async () => {
    expect(
      await compile(
        'client',
        `
import * as Start from '@tanstack/react-start'
const createStart = 'createClientOnlyFn'
export const read = Start[createStart](() => ({ requestMiddleware: [] }))
`,
      ),
    ).toBeNull()
  })
})
