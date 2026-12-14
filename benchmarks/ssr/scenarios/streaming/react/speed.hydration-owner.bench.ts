import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { expect } from 'vitest'
import { ssrBench } from '../../../bench'
import type * as HydrationScripts from '../../../../../packages/router-core/dist/esm/ssr/hydrationScripts.js'

// Load the production owner without Vitest transforms or changes to other cases.
const {
  createHydrationScripts,
  HydrationScriptOutputState,
}: typeof HydrationScripts = createRequire(import.meta.url)(
  '../../../../../packages/router-core/dist/esm/ssr/hydrationScripts.js',
)

function prepare() {
  const owner = createHydrationScripts(undefined, [])
  owner.takeInitialHydrationScriptTags()
  const output = owner.claimOutput()
  owner.liftBarrier()
  for (let index = 0; index < 4095; index++) {
    const source = Buffer.allocUnsafe(4096).fill(97 + (index % 20))
    source.write(`r${index.toString(36).padStart(6, '0')}:`, 0, 'ascii')
    owner.pushSource(source.toString('latin1'))
  }
  owner.finish()
  return { owner, output }
}

let stream = prepare()
let bytes = 0
function checkDrain() {
  expect(stream.output.state).toBe(HydrationScriptOutputState.Done)
  expect(bytes).toBe(16_790_329)
  stream.owner.cleanup()
}

// The ssr-streaming worker's hydration-owner-4095x4k digest covers every
// source in order, including the final $_TSR.e() and script framing.
const hash = createHash('sha256')
for (let i = 0; i < 273; i++) {
  const chunk = stream.output.pullChunk()
  expect(chunk.byteLength).toBeLessThanOrEqual(64 * 1024)
  hash.update(chunk)
  bytes += chunk.byteLength
}
checkDrain()
expect(hash.digest('hex')).toBe(
  '1212ccb057e1c75b129a03cf5bf6663922a5c6ce19606c0e891ae588ea813647',
)

ssrBench(
  'hydration-owner-4095x4k',
  () => {
    const { output } = stream
    let totalBytes = 0
    while (
      output.state === HydrationScriptOutputState.Ready ||
      output.state === HydrationScriptOutputState.Active
    ) {
      totalBytes += output.pullChunk().byteLength
    }
    bytes = totalBytes
  },
  {
    beforeEach() {
      stream = prepare()
    },
    afterEach: checkDrain,
  },
)
