import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pairedCpu } from './local-cpu-results.ts'
import { cpuCache, verifyCpuBuild } from './local-cpu-revisions.ts'
import type { PreparedCpu } from './local-cpu-revisions.ts'

export async function checkControls(
  { harness, baseline, candidate }: PreparedCpu,
  cache = cpuCache,
) {
  const { key, digest } = baseline.build
  assert.equal(baseline.sha, harness)
  assert.equal(candidate.sha, harness)
  assert.equal(candidate.build.key, key)
  assert.equal(candidate.build.digest, digest)
  // Reuse the verified archive with a deliberately wrong input key. Never
  // write to it or treat a missing build as evidence that this check works.
  const entry = join(cache, key)
  assert.equal(verifyCpuBuild(entry, key).digest, digest)
  assert.throws(
    () => verifyCpuBuild(entry, `${key}-stale`),
    /Invalid CPU benchmark cache/,
  )

  function synthetic(name: string, mean: number) {
    const row = {
      file: 'synthetic',
      test: name,
      group: name,
      name,
      latency: { mean, max: mean, rme: 0, samplesCount: 2 },
    }
    return { startedAt: 'synthetic', cpuBusy: 0, cases: new Map([[name, row]]) }
  }
  await assert.rejects(
    pairedCpu(2, async (variant) => synthetic(variant, 1)),
    /Unmatched benchmark/,
  )
  const { comparisons } = await pairedCpu(6, async (variant, replica) =>
    synthetic('noise', variant === 'baseline' ? 1 : replica % 2 ? 0.5 : 1.5),
  )
  assert.equal(comparisons[0]!.verdict, 'inconclusive')
  return {
    staleBuild: 'rejected',
    mismatchedWorkload: 'rejected',
    noise: comparisons[0]!.verdict,
  }
}

export function calibrationResult(
  comparisons: Awaited<ReturnType<typeof pairedCpu>>['comparisons'],
) {
  const same = comparisons.find((row) => row.test === 'A/A')
  const extra = comparisons.find((row) => row.test === 'injected work')
  if (!same || !extra || comparisons.length !== 2) {
    throw new Error('Expected both A/A and injected work in calibration')
  }
  if (
    (same.verdict !== 'same' && same.verdict !== 'inconclusive') ||
    (extra.verdict !== 'slower' && extra.verdict !== 'inconclusive')
  ) {
    return 'failed: expected equivalent A/A and a slowdown with injected work'
  }
  if (same.verdict === 'inconclusive' || extra.verdict === 'inconclusive') {
    return 'inconclusive: too noisy or too few replicas; retry on a quiet machine with more replicas'
  }
  return 'passed'
}
