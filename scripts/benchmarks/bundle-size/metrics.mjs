export const metricLabels = {
  initialRawBytes: 'initial raw',
  rawBytes: 'total raw',
  initialBrotliBytes: 'initial Brotli',
  brotliBytes: 'total Brotli',
  initialGzipBytes: 'initial gzip',
  gzipBytes: 'total gzip',
}

export const metricKeys = Object.keys(metricLabels)

export function signed(value) {
  return Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value}` : 'n/a'
}

function bytes(value) {
  return Number.isFinite(value) ? value : 'n/a'
}

export function formatSizes(metric) {
  return `initial raw=${bytes(metric.initialRawBytes)} brotli=${bytes(metric.initialBrotliBytes)} gzip=${bytes(metric.initialGzipBytes)} | total raw=${bytes(metric.rawBytes)} brotli=${bytes(metric.brotliBytes)} gzip=${bytes(metric.gzipBytes)}`
}

export function compareMetrics(id, before, after) {
  function delta(key) {
    return Number.isFinite(before?.[key]) && Number.isFinite(after?.[key])
      ? after[key] - before[key]
      : undefined
  }

  return {
    id,
    initialRawBaseline: before?.initialRawBytes,
    initialRawCurrent: after?.initialRawBytes,
    initialRawDelta: delta('initialRawBytes'),
    rawBaseline: before?.rawBytes,
    rawCurrent: after?.rawBytes,
    rawDelta: delta('rawBytes'),
    initialBrotliDelta: delta('initialBrotliBytes'),
    brotliDelta: delta('brotliBytes'),
    // These fields have always represented gzip in machine-readable diffs.
    baseline: before?.gzipBytes,
    current: after?.gzipBytes,
    delta: delta('gzipBytes'),
    initialDelta: delta('initialGzipBytes'),
  }
}

export function formatComparison(row) {
  return [
    row.id,
    `initial raw=${bytes(row.initialRawBaseline)}->${bytes(row.initialRawCurrent)} (${signed(row.initialRawDelta)})`,
    `brotli=${signed(row.initialBrotliDelta)} gzip=${signed(row.initialDelta)}`,
    `| total raw=${bytes(row.rawBaseline)}->${bytes(row.rawCurrent)} (${signed(row.rawDelta)})`,
    `brotli=${signed(row.brotliDelta)} gzip=${signed(row.delta)}`,
  ].join(' ')
}

export function byRawSize(a, b) {
  return b.initialRawBytes - a.initialRawBytes || b.rawBytes - a.rawBytes
}
