import { median, summarize } from '../../browser-nav/src/stats.ts'

export interface Level {
  connections: number
  requests: number
  requestsPerSecond: number
  p50: number
  p95: number
  p99: number
  /** User and system CPU time of the server process, all threads. */
  cpuMsPerRequest: number
  /** Share of the time that the main thread was not waiting for work. */
  serverBusy: number
  clientBusy: number
  rssMb: number
}

export interface Result {
  name: string
  /** One list of levels per round, in the order of the rounds. */
  rounds: Array<Array<Level>>
}

/** Above this, a main thread has no room left to go faster. */
const SATURATED = 0.95

const best = (levels: Array<Level>) =>
  levels.reduce((a, b) => (b.requestsPerSecond > a.requestsPerSecond ? b : a))

/** Median of every field over the rounds, per connection count. */
function medians({ rounds }: Result) {
  return rounds[0]!.map((level, index) => {
    const entries = Object.keys(level).map((key) => [
      key,
      median(rounds.map((levels) => levels[index]![key as keyof Level])),
    ])
    return Object.fromEntries(entries) as Level
  })
}

export function summarizeResults(results: Array<Result>) {
  const maxima = results.map(({ rounds }) =>
    rounds.map((levels) => best(levels).requestsPerSecond),
  )
  return results.map((result, index) => {
    const levels = medians(result)
    const top = best(levels)
    const warnings: Array<string> = []
    if (top.clientBusy >= SATURATED) {
      warnings.push(
        'the load client was saturated, so the server may be able to do more',
      )
    } else if (top.serverBusy < SATURATED) {
      warnings.push(
        'the server was not saturated, so this may not be its maximum',
      )
    }
    if (levels.length > 1 && top === levels.at(-1)) {
      warnings.push(
        'the highest connection count was the fastest, so try more connections',
      )
    }
    // Rounds are the independent samples. Pairing them removes drift, and
    // logarithms make a doubling and a halving the same distance.
    const change =
      index > 0 && maxima[index]!.length > 1
        ? summarize(
            maxima[index]!.map((value, round) =>
              Math.log(value / maxima[0]![round]!),
            ),
          )
        : undefined
    const percent = (value: number) => (Math.exp(value) - 1) * 100
    return {
      name: result.name,
      max: median(maxima[index]!),
      range: [Math.min(...maxima[index]!), Math.max(...maxima[index]!)],
      connections: top.connections,
      change: change && {
        percent: percent(change.mean),
        low: percent(change.low),
        high: percent(change.high),
      },
      levels,
      warnings,
    }
  })
}

const signed = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`
const share = (value: number) => `${Math.round(value * 100)}%`

export function formatSummary(summary: ReturnType<typeof summarizeResults>) {
  const lines = [
    `| Server | Max req/s | Range | Connections | vs ${summary[0]!.name} (95% CI) |`,
    '| --- | ---: | ---: | ---: | ---: |',
    ...summary.map(
      ({ name, max, range, connections, change }) =>
        `| ${name} | ${max.toFixed(0)} | ${range.map((value) => value.toFixed(0)).join('–')} | ${connections} | ${change ? `${signed(change.percent)} [${signed(change.low)}, ${signed(change.high)}]` : '–'} |`,
    ),
    '',
    '| Server | Connections | req/s | p50 ms | p95 ms | p99 ms | CPU ms/req | Server busy | Client busy | RSS MB |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...summary.flatMap(({ name, levels }) =>
      levels.map(
        (level) =>
          `| ${name} | ${level.connections} | ${level.requestsPerSecond.toFixed(0)} | ${level.p50.toFixed(2)} | ${level.p95.toFixed(2)} | ${level.p99.toFixed(2)} | ${level.cpuMsPerRequest.toFixed(3)} | ${share(level.serverBusy)} | ${share(level.clientBusy)} | ${level.rssMb.toFixed(0)} |`,
      ),
    ),
  ]
  for (const { name, warnings } of summary) {
    for (const warning of warnings) {
      lines.push('', `Warning: ${name}: ${warning}.`)
    }
  }
  return lines.join('\n')
}
