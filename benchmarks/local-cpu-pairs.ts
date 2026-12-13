import fs from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { comparisonOptions } from './local-cpu-compare.ts'
import { pairedCpu, readCpuReport } from './local-cpu-results.ts'
import { withCpuRevisions } from './local-cpu-revisions.ts'
import { calibrationResult, checkControls } from './local-cpu-selftest.ts'
import { main, runJobs } from './with-machine.ts'

await main(async () => {
  if (!process.env.TSR_BENCHMARK_OWNER) {
    throw new Error(
      'CPU comparisons require a local benchmark reservation. Use pnpm benchmark:compare outside CI.',
    )
  }
  const { selection, replicas, values } = comparisonOptions(
    process.argv.slice(2),
  )
  const startedAt = new Date().toISOString()
  const output =
    values.outputFile ??
    join('artifacts', 'benchmarks', `${selection.suite}-${startedAt}.json`)
  const report = await withCpuRevisions(selection, async (prepared) => {
    const { harness, workload, baseline, candidate } = prepared
    const synthetic = values.selftest
      ? await checkControls(prepared)
      : undefined
    const result = await pairedCpu(replicas, async (variant, replica) => {
      const job = prepared[variant].measurement()
      // Don't let durations from one revision reorder subsequent files.
      job.args.push('--no-cache')
      const phase = `replica ${replica}/${replicas} ${variant}`
      const log = `${job.outputFile}.log`
      const stdout = fs.openSync(log, 'w')
      let cpuBusy: number | undefined
      const startedAt = new Date().toISOString()
      try {
        const code = await runJobs(
          workload.suite,
          [
            {
              ...job,
              phase,
              stdout,
              env: values.selftest
                ? { ...job.env, TSR_CPU_ARM: variant }
                : job.env,
            },
          ],
          '0',
          {
            ...values,
            onBusy: (busy) => {
              cpuBusy = busy
            },
          },
        )
        if (code !== 0 || cpuBusy === undefined) {
          throw new Error(`${phase} failed (exit ${code})`)
        }
        return { startedAt, cpuBusy, cases: readCpuReport(job, workload) }
      } catch (error) {
        console.error(fs.readFileSync(log, 'utf8'))
        throw error
      } finally {
        fs.closeSync(stdout)
      }
    })
    return {
      startedAt,
      finishedAt: new Date().toISOString(),
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpu: os.cpus()[0]?.model,
      harness,
      workload,
      replicas,
      baseline: {
        ref: selection.baseline,
        sha: baseline.sha,
        build: baseline.build,
      },
      candidate: {
        ref: selection.candidate,
        sha: candidate.sha,
        build: candidate.build,
      },
      options: values,
      selftest: synthetic && {
        synthetic,
        calibration: calibrationResult(result.comparisons),
      },
      ...result,
    }
  })
  fs.mkdirSync(dirname(output), { recursive: true })
  const json = JSON.stringify(report, null, 2)
  fs.writeFileSync(output, `${json}\n`, { flag: 'wx' })
  if (values.json) {
    console.log(json)
  } else {
    console.log(
      `${selection.suite}: ${report.baseline.sha.slice(0, 10)} -> ${report.candidate.sha.slice(0, 10)} (${replicas} paired replicas)`,
    )
    for (const row of report.comparisons) {
      const { baseline, candidate, delta, low, high, percent, verdict } = row
      const label = [
        ...new Set([row.file, row.test, row.group, row.name]),
      ].join(' > ')
      console.log(
        `${label}: ${baseline.toPrecision(4)} -> ${candidate.toPrecision(4)} ms, ` +
          `${delta.toPrecision(3)} ms (${percent.toFixed(1)}%), 95% CI [${low.toPrecision(3)}, ${high.toPrecision(3)}] ms: ${verdict}`,
      )
    }
  }
  console.error(`Report: ${output}`)
  if (report.selftest) {
    console.error(
      'Synthetic checks: stale build and mismatched workload rejected; noise inconclusive',
    )
    console.error(`Measured calibration: ${report.selftest.calibration}`)
    return report.selftest.calibration === 'passed' ? 0 : 1
  }
  return 0
})
