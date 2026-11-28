/**
 * Vitest `setupFiles` entry of the concurrent projects (after
 * `./test-scope-setup`): what the process prints while the file's tests run
 * at once belongs to no one test, so the file reads it as a whole
 * (`captureFilePrinted`), from before its own hooks to after their
 * teardowns (a setup file's `aroundAll` is the outermost), and fails when
 * anything printed is a problem (a warning or an error), quoting it. A test
 * asserting that something is printed belongs in a serial file. A project
 * with `restoreMocks` turns it off: Vitest would restore the file's spies
 * before each test.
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
