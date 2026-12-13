export const BENCHMARK_NAME = 'Bundle Size (initial raw)'
const LEGACY_NAME = 'Bundle Size (gzip)'

export function parseMaybeDataJs(raw) {
  return JSON.parse(
    raw
      .trim()
      .replace(/^window\.BENCHMARK_DATA\s*=\s*/, '')
      .replace(/;$/, ''),
  )
}

export function benchmarkRow(metric) {
  return {
    name: metric.id,
    unit: 'bytes',
    value: metric.initialRawBytes,
    extra: `raw=${metric.rawBytes}; initial_brotli=${metric.initialBrotliBytes}; brotli=${metric.brotliBytes}; initial_gzip=${metric.initialGzipBytes}; gzip=${metric.gzipBytes}`,
  }
}

function readMetric(bench, legacy) {
  const extra = {}
  if (typeof bench.extra === 'string') {
    for (const part of bench.extra.split(';')) {
      const match = /^(\w+)\s*=\s*(\d+)$/.exec(part.trim())
      if (match && Number.isSafeInteger(Number(match[2]))) {
        extra[match[1]] = Number(match[2])
      }
    }
  }
  const value = Number.isFinite(bench.value) ? bench.value : undefined
  return {
    id: bench.name,
    initialRawBytes: legacy ? extra.initial_raw : value,
    rawBytes: extra.raw,
    initialBrotliBytes: extra.initial_brotli,
    brotliBytes: extra.brotli,
    initialGzipBytes: extra.initial_gzip,
    gzipBytes: legacy ? value : extra.gzip,
  }
}

export function findCommit(ids, sha) {
  if (!sha || ids.has(sha)) {
    return sha
  }
  const matches = [...ids].filter(
    (id) => id.startsWith(sha) || sha.startsWith(id),
  )
  if (matches.length > 1) {
    throw new Error(`Ambiguous bundle-size commit: ${sha}`)
  }
  return matches[0] ?? sha
}

// The action's `value` changes meaning only across explicitly named series.
export function historyEntries(history, baseSha) {
  const snapshots = new Map()
  const series = [LEGACY_NAME, BENCHMARK_NAME]
  const ids = [
    ...new Set(
      series
        .flatMap((name) => history?.entries?.[name] ?? [])
        .map((entry) => entry.commit?.id)
        .concat(baseSha)
        .filter((id) => /^[a-f0-9]+$/i.test(id)),
    ),
  ].sort()
  // Sorted prefixes precede their extensions. Only distinct longest IDs
  // count as matches, even when no snapshot stores a full SHA.
  const commits = new Set(
    ids.filter((id, index) => !ids[index + 1]?.startsWith(id)),
  )
  for (const name of series) {
    for (const entry of history?.entries?.[name] ?? []) {
      // Keep the earliest known time for a commit. A previous backfill may
      // have stored its later replay time instead of the commit time.
      const sha = findCommit(commits, entry.commit?.id)
      const key = sha || entry
      const timestamp = Date.parse(entry.commit?.timestamp)
      const date = Number.isFinite(timestamp) ? timestamp : entry.date
      if (!snapshots.has(key)) {
        snapshots.set(key, {
          commit: { ...entry.commit, id: sha },
          date,
          metrics: new Map(),
        })
      }
      const snapshot = snapshots.get(key)
      if (Number.isFinite(date) && date < (snapshot.date ?? Infinity)) {
        snapshot.date = date
        snapshot.commit.timestamp = entry.commit?.timestamp
      }
      const { metrics } = snapshot
      for (const bench of entry.benches ?? []) {
        if (
          typeof bench?.name !== 'string' ||
          (bench.unit !== undefined && bench.unit !== 'bytes')
        ) {
          continue
        }
        const metric = readMetric(bench, name === LEGACY_NAME)
        const previous = metrics.get(bench.name)
        if (previous) {
          for (const field of Object.keys(metric)) {
            metric[field] ??= previous[field]
          }
        }
        metrics.set(bench.name, metric)
      }
    }
  }
  return [...snapshots.values()].sort((a, b) => a.date - b.date)
}
