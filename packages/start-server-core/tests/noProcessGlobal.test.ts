// @vitest-environment node
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

// The ReferenceError this guards against only exists in a production server
// bundle running in a host without a `process` global, such as an isolated VM
// or a worker-like runtime. Bundlers statically replace the env reads they
// know about (`NODE_ENV`, `TSS_ROUTER_BASEPATH`, `TSS_SERVER_FN_BASE`), but
// leave `process.env.TSS_PRERENDERING` and `process.env.TSS_SHELL` in place,
// because prerendering sets those at runtime (vite/prerender.ts and
// rsbuild/post-build.ts set them in-process before loading the built server).
//
// To reproduce that state from source, every import of the module is stubbed,
// the three bundler-replaced tokens are applied as textual defines, and the
// resulting module is loaded with `globalThis.process` deleted.

vi.mock('@tanstack/history', () => stubNamespace())
vi.mock('@tanstack/start-client-core', () => stubNamespace())
vi.mock('@tanstack/router-core', () => stubNamespace())
vi.mock('@tanstack/router-core/ssr/server', () => stubNamespace())
vi.mock('@tanstack/start-storage-context', () => stubNamespace())
vi.mock('../src/internal-request-response', () => stubNamespace())
vi.mock('../src/router-manifest', () => stubNamespace())
vi.mock('../src/server-functions-handler', () => stubNamespace())
vi.mock('../src/early-hints', () => stubNamespace())
vi.mock('../src/finalManifest', () => stubNamespace())
vi.mock('../src/constants', () => stubNamespace())
vi.mock(
  '../src/serializer/ServerFunctionSerializationAdapter',
  () => stubNamespace(),
)

function stubNamespace() {
  return new Proxy(
  	{},
  	{
  		has: (_target, prop) =>
  			prop === 'then' || prop === '__esModule' || typeof prop === 'string',
  		get: (_target, prop) => {
  			if (prop === 'then' || prop === '__esModule') {
  				return undefined
  			}
  			return (..._args: Array<unknown>) => ({})
  		},
  	},
  )
}

// The same replacements a production build applies to this module.
const BUNDLER_DEFINES: Array<[string, string]> = [
  ['process.env.NODE_ENV', '"production"'],
  ['process.env.TSS_ROUTER_BASEPATH', '"/"'],
  ['process.env.TSS_SERVER_FN_BASE', '"./_server"'],
  ['process.env.TSS_DEV_SERVER', '"false"'],
]

const simFile = join(__dirname, '.no-process-global.sim.ts')
afterAll(() => {
  try {
  	unlinkSync(simFile)
  } catch {
  	// already removed
  }
})

describe('createStartHandler module load', () => {
  it('loads in a host without a process global', async () => {
  	const source = readFileSync(
  		resolve(__dirname, '../src/createStartHandler.ts'),
  		'utf8',
  	)
  	let sim = source
  	for (const [token, replacement] of BUNDLER_DEFINES) {
  		sim = sim.split(token).join(replacement)
  	}
  	// The copy lives next to this test, so its relative imports must be
  	// re-pointed at the source directory (vi.mock above keys on the same
  	// resolved modules).
  	sim = sim.replace(/from '\.\//g, "from '../src/")
  	writeFileSync(simFile, sim)

  	const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'process')
  	// @ts-expect-error simulating a host without a process global
  	delete globalThis.process
  	try {
  		const mod = await import(simFile)
  		expect(mod.createStartHandler).toBeTypeOf('function')
  	} finally {
  		if (descriptor) {
  			Object.defineProperty(globalThis, 'process', descriptor)
  		}
  	}
  })
})
