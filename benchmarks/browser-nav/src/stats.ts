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
  const tabled = T95[df - 1]
  if (tabled !== undefined) {
    return tabled
  }
  // Beyond the table, solve p(t) = 0.05; the value lies between z and t(30).
  let low = 1.96
  let high = T95.at(-1)!
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2
    if (tTestP(middle, df) > 0.05) {
      low = middle
    } else {
      high = middle
    }
  }
  return (low + high) / 2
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

// Log-gamma (Lanczos) and the regularized incomplete beta function
// (continued fraction, Numerical Recipes 6.4), for Student-t p-values.
function logGamma(x: number): number {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ]
  let y = x
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5)
  let series = 1.000000000190015
  for (const coefficient of c) {
    series += coefficient / ++y
  }
  return -tmp + Math.log((2.5066282746310005 * series) / x)
}

function betaContinuedFraction(a: number, b: number, x: number) {
  const tiny = 1e-30
  let c = 1
  let d = 1 - ((a + b) * x) / (a + 1)
  d = 1 / (Math.abs(d) < tiny ? tiny : d)
  let h = d
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2))
    d = 1 + aa * d
    d = 1 / (Math.abs(d) < tiny ? tiny : d)
    c = 1 + aa / c
    c = Math.abs(c) < tiny ? tiny : c
    h *= d * c
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1))
    d = 1 + aa * d
    d = 1 / (Math.abs(d) < tiny ? tiny : d)
    c = 1 + aa / c
    c = Math.abs(c) < tiny ? tiny : c
    const delta = d * c
    h *= delta
    if (Math.abs(delta - 1) < 1e-12) {
      break
    }
  }
  return h
}

function incompleteBeta(x: number, a: number, b: number) {
  if (x <= 0) {
    return 0
  }
  if (x >= 1) {
    return 1
  }
  const front = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  )
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(a, b, x)) / a
    : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b
}

/** Two-sided p-value of a Student-t statistic. */
export function tTestP(t: number, df: number) {
  if (Number.isNaN(t)) {
    return 1
  }
  if (!Number.isFinite(t)) {
    return 0
  }
  return incompleteBeta(df / (df + t * t), df / 2, 0.5)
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
  /** Two-sided paired p-value before multiple-comparison adjustment. */
  p: number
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
  const standardError = Math.sqrt(variance / diffs.length)
  const margin = tCritical95(diffs.length - 1) * standardError
  const baselineMean = mean(baseline)
  const candidateMean = mean(candidate)
  // Subtracting large page timestamps can introduce round-off far below
  // the clock's resolution. Ignore differences below a nanosecond.
  const tolerance = 1e-6
  // Identical nonzero differences are common for frame-quantized timings and
  // rates. The t statistic is undefined; all signs agree in either direction
  // with probability 2 / 2^n under the paired sign-test null.
  const p = diffs.every((value) => Math.abs(value - delta) <= tolerance)
    ? Math.abs(delta) <= tolerance
      ? 1
      : 2 ** (1 - diffs.length)
    : tTestP(delta / standardError, diffs.length - 1)
  const width = Math.max(band.ms, (band.percent / 100) * Math.abs(baselineMean))
  const low = delta - margin
  const high = delta + margin
  let verdict: Verdict = 'inconclusive'
  if (low >= -width - tolerance && high <= width + tolerance) {
    verdict = 'same'
  } else if (low > tolerance && delta >= width - tolerance && p <= 0.05) {
    verdict = 'slower'
  } else if (high < -tolerance && -delta >= width - tolerance && p <= 0.05) {
    verdict = 'faster'
  }
  return {
    baseline: baselineMean,
    candidate: candidateMean,
    delta,
    low,
    high,
    percent: baselineMean > 0 ? (delta / baselineMean) * 100 : null,
    replicas: diffs.length,
    band: width,
    p,
    verdict,
  }
}

/**
 * Holm's step-down correction over one family of comparisons: a `faster` or
 * `slower` verdict survives only if its p-value stays below 0.05 / (m − rank).
 * Without it, a table of ~100 comparisons shows a few false verdicts per run.
 */
export function applyHolm(
  comparisons: ReadonlyArray<Comparison>,
  alpha = 0.05,
) {
  const sorted = [...comparisons].sort((a, b) => a.p - b.p)
  let rejecting = true
  sorted.forEach((comparison, rank) => {
    rejecting &&= comparison.p <= alpha / (sorted.length - rank)
    if (
      !rejecting &&
      (comparison.verdict === 'faster' || comparison.verdict === 'slower')
    ) {
      comparison.verdict = 'inconclusive'
    }
  })
}
