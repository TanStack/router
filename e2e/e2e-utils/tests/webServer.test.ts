import { stripVTControlCharacters } from 'node:util'
import { expect, test, vi } from 'vitest'
import { appServerReadyPattern, buildThen } from '../src/webServer'

test.each([
  '➜  Local:   http://localhost:49152/',
  '\u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m49152\u001b[22m/\u001b[39m',
  'Listening on http://[::]:49152',
  'E2E app: http://localhost:49152',
  'Accepting connections at http://localhost:49152',
  'Local: https://localhost:49152/',
])('captures a bound application port from %s', (line) => {
  expect(
    appServerReadyPattern.exec(stripVTControlCharacters(line))?.groups
      ?.E2E_APP_PORT,
  ).toBe('49152')
})

test('does not confuse an arbitrary URL with app readiness', () => {
  expect(appServerReadyPattern.test('fetching http://localhost:49152')).toBe(
    false,
  )
})

test.each([
  ['test:e2e', 'pnpm start'],
  ['test:e2e--vite-ssr', 'pnpm start'],
  ['test:e2e:preview', 'pnpm build && pnpm start'],
  [undefined, 'pnpm build && pnpm start'],
])('with the Nx target %s, the app server command is %s', (target, command) => {
  vi.stubEnv('NX_TASK_TARGET_TARGET', target)
  expect(buildThen('pnpm start')).toBe(command)
})
