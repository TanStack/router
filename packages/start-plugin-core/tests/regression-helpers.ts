/**
 * The fast-tier Start compiler test kit on the public Start host
 * (`./start-host`). Tests write the modules a user writes and observe what a
 * user observes: what a page gets and loads, what server code gets, what an
 * environment serves and the compile error it throws. Nothing here names a
 * compiler internal; a server fn is identified by its public `url`.
 */
import { parseSync } from 'vite'
import { expect } from 'vitest'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type { StartCase, StartHost } from './start-host'

export { createStartHost } from './start-host'
export type {
  StartCase,
  StartFramework as Framework,
  StartHost,
  StartPreview,
} from './start-host'
export {
  expectCompileError,
  expectNoClientHandler,
  expectNotSplit,
  serverOnlyModule,
  throwsError,
} from './diagnostics'

/** The case file a test's module is written to, by default. */
export const moduleFile = 'module.tsx'

/** What `settle` gives for a call that throws, so a returned value is never mistaken for a throw. */
export class Thrown {
  constructor(readonly error: unknown) {}
}

/** What calling `run` gives: its value or `Thrown`; a non-function is given back as is (J4.10). */
export function settle(run: unknown) {
  if (typeof run !== 'function') {
    return run
  }
  try {
    return run()
  } catch (error) {
    return new Thrown(error)
  }
}

/** The value `run` resolves to, or `Thrown` with what it throws or rejects with. */
export async function settleAsync(run: () => unknown) {
  try {
    return await run()
  } catch (error) {
    return new Thrown(error)
  }
}

/** What the page's `settle` gave (`pagePrelude`). */
export type PageSettled =
  | { value: unknown }
  | { thrown: { name?: string; message: string } }

/** A page `settle` result: the value, or a `Thrown` `Error` of the page error's name and message. */
export function fromPage(settled: PageSettled): unknown {
  if ('thrown' in settled) {
    const error = new Error(settled.thrown.message)
    if (settled.thrown.name) {
      error.name = settled.thrown.name
    }
    return new Thrown(error)
  }
  return settled.value
}

/**
 * An environment's refusal to serve `file`: the error it threw and what the
 * app reported on every channel meanwhile (SPEC §5.7).
 */
export class CompileFailure extends Error {
  constructor(
    readonly error: unknown,
    readonly reported: Array<ChannelDiagnostic>,
    readonly file: string,
  ) {
    super(error instanceof Error ? error.message : String(error), {
      cause: error,
    })
    this.name = 'CompileFailure'
  }
}

/** The `CompileFailure` of an environment serving a case file, or `undefined` when it serves it. */
export async function compileError(
  startCase: StartCase,
  environment: 'client' | 'ssr' | 'rsc' = 'client',
  file = moduleFile,
): Promise<CompileFailure | undefined> {
  const mark = startCase.diagnostics().length
  try {
    await startCase.served(file, environment)
    return undefined
  } catch (error) {
    return new CompileFailure(
      error,
      startCase
        .diagnostics()
        .slice(mark)
        .filter((diagnostic) => diagnostic.severity !== 'info'),
      startCase.file(file),
    )
  }
}

/** A case whose module every environment served and evaluated. */
export interface ServedCase extends StartCase {
  /** What each environment serves for the module. */
  code: { client: string; ssr: string }
}

/**
 * Writes a case and checks it works everywhere: client and SSR serve it, SSR
 * evaluates it, a page imports it without an error. Returns the served code.
 */
export async function serveCase(
  host: StartHost,
  files: Record<string, string>,
  options: { file?: string } = {},
): Promise<ServedCase> {
  const file = options.file ?? moduleFile
  const startCase = await host.case(files)
  const client = await startCase.served(file, 'client')
  const ssr = await startCase.served(file, 'ssr')
  await startCase.ssr(file)
  const run = await startCase.client('return true', { file })
  expect(run.errors, `page errors importing ${file}`).toEqual([])
  return { ...startCase, code: { client, ssr } }
}

/**
 * Calls a server fn from the host's page: `fn` (an expression of `module`,
 * e.g. `module.api.read`) with `{ data }`. Gives the JSON result, or throws
 * the page error.
 */
export async function callFromClient(
  startCase: StartCase,
  fn: string,
  data?: unknown,
  options: { file?: string } = {},
): Promise<unknown> {
  const run = await startCase.client<PageSettled>(
    `const fn = ${fn}
if (typeof fn !== 'function') {
  throw new Error(${JSON.stringify(`${fn} is not a function on the client`)} + ': ' + typeof fn)
}
return settle(() => fn({ data: ${data === undefined ? 'undefined' : JSON.stringify(data)} }))`,
    options,
  )
  const result = fromPage(run.result)
  if (result instanceof Thrown) {
    throw result.error
  }
  return result
}

/** Calls `fn` (as for `callFromClient`) of the SSR module with `{ data }` inside a real request. */
export async function callOnServer(
  startCase: StartCase,
  fn: string,
  data?: unknown,
  options: { file?: string } = {},
): Promise<unknown> {
  const module = await startCase.ssr(options.file)
  const server: unknown = new Function('module', `return (${fn})`)(module)
  expect(server, `${fn} on the server`).toBeTypeOf('function')
  return startCase.inRequest(() =>
    (server as (options: { data?: unknown }) => unknown)({ data }),
  )
}

/** `callFromClient` and `callOnServer`, checked to give the same result. */
export async function callServerFnThroughCallers(
  startCase: StartCase,
  fn: string,
  data?: unknown,
  options: { file?: string } = {},
): Promise<unknown> {
  const client = await callFromClient(startCase, fn, data, options)
  const server = await callOnServer(startCase, fn, data, options)
  expect(server, `${fn} called by server code`).toEqual(client)
  return client
}

/** The distinct `url`s of the server fns among the values of `namespace` (a page expression). */
export async function serverFnUrls(
  startCase: StartCase,
  namespace = 'module',
  options: { file?: string } = {},
): Promise<Array<string>> {
  const run = await startCase.client<Array<string>>(
    `return serverFnUrls(${namespace})`,
    options,
  )
  return run.result
}

/** Runs a page script and returns its JSON result (`StartCase.client`). */
export async function inPage<T = unknown>(
  startCase: StartCase,
  script: string,
  options: { file?: string } = {},
): Promise<T> {
  return (await startCase.client<T>(script, options)).result
}

/** The directives of a module's directive prologue, in order. */
export function directivePrologue(code: string) {
  const { program } = parseSync('module.tsx', code, { sourceType: 'module' })
  const directives: Array<string> = []
  for (const statement of program.body) {
    if (
      statement.type !== 'ExpressionStatement' ||
      !('directive' in statement) ||
      typeof statement.directive !== 'string'
    ) {
      break
    }
    directives.push(statement.directive)
  }
  return directives
}
