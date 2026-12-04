// Replicas, not the correlated clicks inside one browser context, are the
// independent samples. Every summary here works on per-replica values.

const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201,
  2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074,
  2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
]

/** Two-sided 95% Student-t critical value. */
export function tCritical95(df: number): number {
  if (!Number.isInteger(df) || df < 1) {
    throw new Error(`Invalid degrees of freedom: ${df}`)
  }
  return T95[df - 1] ?? 1.96
}

export function mean(values: ReadonlyArray<number>): number {
  if (!values.length) {
    throw new Error('mean() of an empty list')
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function median(values: ReadonlyArray<number>): number {
  if (!values.length) {
    throw new Error('median() of an empty list')
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export type Verdict = 'same' | 'faster' | 'slower' | 'inconclusive'

/** Mean with a Student-t 95% CI. */
export function summarize(values: ReadonlyArray<number>) {
  const center = mean(values)
  if (values.length < 2) {
    return { mean: center, low: center, high: center }
  }
  const variance =
    values.reduce((sum, value) => sum + (value - center) ** 2, 0) /
    (values.length - 1)
  const margin =
    tCritical95(values.length - 1) * Math.sqrt(variance / values.length)
  return { mean: center, low: center - margin, high: center + margin }
}

export interface Comparison {
  /** Mean of the baseline's per-replica values. */
  baseline: number
  /** Mean of the candidate's per-replica values. */
  candidate: number
  /** Mean paired difference, candidate − baseline. */
  delta: number
  low: number
  high: number
  /** delta / baseline in percent, null when the baseline is not positive. */
  percent: number | null
  replicas: number
  band: number
  verdict: Verdict
}

export interface NoiseBand {
  ms: number
  percent: number
}

/**
 * Compares paired per-replica values (lower is better for every metric).
 * `same` needs the whole CI inside ±band; `faster`/`slower` needs the CI to
 * exclude zero and the mean difference to reach the band.
 */
export function compare(
  baseline: ReadonlyArray<number>,
  candidate: ReadonlyArray<number>,
  band: NoiseBand,
): Comparison {
  if (baseline.length !== candidate.length || baseline.length < 2) {
    throw new Error('compare() needs at least two paired replicas')
  }
  const diffs = baseline.map((value, i) => candidate[i]! - value)
  const delta = mean(diffs)
  const variance =
    diffs.reduce((sum, value) => sum + (value - delta) ** 2, 0) /
    (diffs.length - 1)
  const margin =
    tCritical95(diffs.length - 1) * Math.sqrt(variance / diffs.length)
  const baselineMean = mean(baseline)
  const width = Math.max(band.ms, (band.percent / 100) * Math.abs(baselineMean))
  const low = delta - margin
  const high = delta + margin
  let verdict: Verdict = 'inconclusive'
  if (low >= -width && high <= width) {
    verdict = 'same'
  } else if (low > 0 && delta >= width) {
    verdict = 'slower'
  } else if (high < 0 && -delta >= width) {
    verdict = 'faster'
  }
  return {
    baseline: baselineMean,
    candidate: mean(candidate),
    delta,
    low,
    high,
    percent: baselineMean > 0 ? (delta / baselineMean) * 100 : null,
    replicas: diffs.length,
    band: width,
    verdict,
  }
}
