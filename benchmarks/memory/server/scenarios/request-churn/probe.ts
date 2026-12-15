import { setImmediate } from 'node:timers/promises'
import { queryObjects } from 'node:v8'
import type { ServerMemoryWorkload } from '#memory-server/benchmark'

// Diagnostic branch only. Run after all CodSpeed measurements in this worker.
export async function probe(workload: ServerMemoryWorkload, requests: number) {
  const types = [
    Request,
    Response,
    AbortSignal,
    AbortController,
    ReadableStream,
    TransformStream,
  ]
  const control = new Request('http://localhost/lifetime-control')
  const repetitions = requests === 1 ? 10 : 1
  for (let batch = 0; batch <= 12; batch++) {
    if (batch > 0) {
      for (let i = 0; i < repetitions; i++) {
        await workload.run()
      }
    }
    if (batch % 4 !== 0) {
      continue
    }
    for (let i = 0; i < 3; i++) {
      await setImmediate()
      global.gc?.()
    }
    const { heapUsed, arrayBuffers } = process.memoryUsage()
    const counts = Object.fromEntries(
      types.map((type) => [type.name, queryObjects(type)]),
    )
    console.log(
      'POST_TEARDOWN',
      workload.name,
      JSON.stringify({
        requests: batch * requests * repetitions,
        heapUsed,
        arrayBuffers,
        counts,
      }),
    )
    if (!counts.Request || control.method !== 'GET') {
      throw new Error('Retained diagnostic request not observed')
    }
  }
}
