import { relative } from 'node:path'

export default class LocalCpuReporter {
  measured = false

  onTestCaseResult(test) {
    if (test.result().state !== 'passed') {
      return
    }
    for (const { tasks } of test.benchmarks()) {
      for (const { name, latency } of tasks) {
        const { mean, max, rme, samplesCount } = latency
        console.log(
          `${relative(process.cwd(), test.module.moduleId)} > ${name}: ` +
            `mean ${mean.toFixed(4)} ms, max ${max.toFixed(4)} ms, ` +
            `RME ±${rme.toFixed(2)}%, ${samplesCount} samples`,
        )
        this.measured = true
      }
    }
  }

  onTestRunEnd(_modules, _errors, reason) {
    if (reason === 'passed' && !this.measured) {
      console.error(
        'No benchmarks matched. Check the file and test name pattern.',
      )
      process.exitCode = 1
    }
  }
}
