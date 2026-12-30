// One round: start a fresh server, warm it up, then load it at each connection count.
import { fork } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import autocannon from 'autocannon'
import { stopJob } from '../../machine.ts'
import { main } from '../../with-machine.ts'
import { pageProblem } from './page.ts'
import type { ChildProcess } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import type { ServerUsage } from './probe.ts'
import type { Level } from './summary.ts'

export interface Round {
  entry: string
  connections: Array<number>
  warmup: number
  duration: number
  output: string
}

const SLUGS = Array.from({ length: 64 }, (_, index) => `record-${index}`)

/** Opening the connections is not part of the measurement. */
const SETTLE_MS = 500

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  server.close()
  await once(server, 'close')
  return port
}

async function start(entry: string) {
  const port = await freePort()
  const server = fork(entry, {
    cwd: path.dirname(entry),
    execArgv: ['--import', new URL('./probe.ts', import.meta.url).href],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: String(port),
    },
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  })
  const url = `http://127.0.0.1:${port}`
  const deadline = performance.now() + 30_000
  for (;;) {
    if (server.exitCode !== null || server.signalCode) {
      throw new Error(`${entry} exited before it answered a request`)
    }
    try {
      const response = await fetch(`${url}/records/${SLUGS[0]}`)
      await response.arrayBuffer()
      return { server, url }
    } catch (error) {
      if (performance.now() > deadline) {
        await stopJob(server.pid!)
        throw new Error(`${entry} did not listen on PORT within 30 s`, {
          cause: error,
        })
      }
      await sleep(50)
    }
  }
}

async function usage(server: ChildProcess) {
  if (!server.connected) {
    throw new Error('The server exited under load')
  }
  server.send('ssr-load:usage')
  const [serverUsage] = (await once(server, 'message', {
    signal: AbortSignal.timeout(10_000),
  })) as [ServerUsage]
  return {
    at: performance.now(),
    server: serverUsage,
    client: performance.eventLoopUtilization(),
  }
}

function busy(
  from: { idle: number; active: number },
  to: { idle: number; active: number },
) {
  const active = to.active - from.active
  return active / (active + to.idle - from.idle)
}

async function load(
  { server, url }: { server: ChildProcess; url: string },
  connections: number,
  seconds: number,
): Promise<Level> {
  let latencies: Array<number> = []
  let problem: string | undefined
  const serials = new Set<string>()
  const options: autocannon.Options = {
    url,
    connections,
    // Stopped below. The limit only ends a run whose parent was killed.
    duration: seconds + 60,
    sampleInt: 100,
    requests: SLUGS.map((slug) => ({
      path: `/records/${slug}`,
      onResponse(status, body) {
        const found = pageProblem(slug, status, body, serials)
        if (found) {
          problem ??= `/records/${slug} returned ${found}`
        }
      },
    })),
  }
  let instance!: autocannon.Instance
  const stopped = new Promise<void>((resolve, reject) => {
    instance = autocannon(options, (error) =>
      error ? reject(error) : resolve(),
    )
  })
  instance.on('response', (_client, _status, _bytes, ms) => {
    latencies.push(ms)
  })
  instance.on('reqError', (error: Error) => {
    problem ??= error.message
  })
  let measured: Array<number>
  let before: Awaited<ReturnType<typeof usage>>
  let after: Awaited<ReturnType<typeof usage>>
  try {
    await sleep(SETTLE_MS)
    before = await usage(server)
    latencies = []
    await sleep(seconds * 1000)
    measured = latencies
    latencies = []
    after = await usage(server)
  } finally {
    instance.stop()
    await stopped
  }
  if (!measured.length) {
    problem ??= 'no response arrived'
  }
  if (problem) {
    throw new Error(`Invalid run at ${connections} connections: ${problem}`)
  }
  measured.sort((a, b) => a - b)
  const percentile = (p: number) =>
    measured[Math.ceil((p / 100) * measured.length) - 1]!
  return {
    connections,
    requests: measured.length,
    requestsPerSecond: (measured.length / (after.at - before.at)) * 1000,
    p50: percentile(50),
    p95: percentile(95),
    p99: percentile(99),
    cpuMsPerRequest:
      (after.server.cpuMs - before.server.cpuMs) / measured.length,
    serverBusy: busy(before.server, after.server),
    clientBusy: busy(before.client, after.client),
    rssMb: after.server.rss / 1024 / 1024,
  }
}

await main(async () => {
  const round: Round = JSON.parse(process.argv[2]!)
  const target = await start(round.entry)
  try {
    await load(target, Math.max(...round.connections), round.warmup)
    const levels: Array<Level> = []
    for (const connections of round.connections) {
      levels.push(await load(target, connections, round.duration))
    }
    fs.writeFileSync(round.output, JSON.stringify(levels))
  } finally {
    await stopJob(target.server.pid!)
  }
  return 0
})
