/**
 * Vitest `setupFiles` entry of the concurrent projects (after
 * `./test-scope-setup`): what the process prints while the file's tests run
 * at once belongs to no one test, so the file reads it as a whole
 * (`captureFilePrinted`) and fails when anything printed is a problem (a
 * warning or an error), quoting it. A test asserting that something is
 * printed belongs in a serial file. The project runs with `restoreMocks`
 * off: Vitest would restore the file's spies before each test.
 */
import { afterAll, beforeAll } from 'vitest'
import { captureFilePrinted, expectNoProblems } from './diagnostic-channel'
import type { ChannelDiagnostic } from './diagnostic-channel'

let stop: () => Array<ChannelDiagnostic> = () => []
beforeAll(() => {
  stop = captureFilePrinted()
})
afterAll(() => {
  expectNoProblems(stop(), "printed while the file's tests ran")
})
