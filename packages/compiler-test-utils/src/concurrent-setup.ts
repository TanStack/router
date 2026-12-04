/**
 * Vitest `setupFiles` entry of the concurrent projects: what the process
 * prints while a file's tests run at once is read for the whole file
 * (`captureFilePrinted`), which fails on any printed warning or error.
 */
import { aroundAll } from 'vitest'
import { captureFilePrinted, expectNoProblems } from './diagnostic-channel'

aroundAll(async (runSuite) => {
  const stop = captureFilePrinted()
  const failed = await runSuite().then(
    () => undefined,
    (error: unknown) => ({ error }),
  )
  const printed = stop()
  // (the file's own failure first, when its hooks failed)
  if (failed) {
    throw failed.error
  }
  expectNoProblems(printed, "printed while the file's tests ran")
})
