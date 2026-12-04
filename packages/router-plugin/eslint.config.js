// @ts-check

import rootConfig, { compilerSourceConfig } from '../../eslint.config.js'
import { concurrentTests } from './concurrent-tests.js'

/**
 * Serial only (TEST-TOOLS-DESIGN.md, Decision B): what registers a close with
 * Vitest's global hooks, on whichever test runs, and what changes the
 * process under every test running at once (R9: capturing what it prints,
 * its `NODE_ENV`). The concurrent files use none of it: Vitest's global
 * `test`, `it` and test hooks, compiler-test-utils' `test-end`, the serial
 * modules, and the serial openers of `route-app.ts` and `build-harness.ts`.
 */
const serialModules = [
  'batch-build',
  'dev-page',
  'dev-server',
  'generator-dev-app',
  'generator-dev-scenarios',
  'generator-watch-session',
  'production-bundle',
  'route-hosts-setup',
  'serial',
]
const serialExports = {
  'route-app': ['loadRoute', 'closeRouteHosts'],
  'build-harness': ['build', 'buildWithRsbuild', 'buildAndRun'],
}

const message =
  'Serial only: a concurrent file opens through the fixtures of tests/test.ts, and captures nothing process-wide.'

export default [
  ...rootConfig,
  ...compilerSourceConfig,
  {
    // Route files the tests copy into their apps, outside the TypeScript
    // project (tsconfig.json)
    ignores: ['tests/**/test-files/**'],
  },
  {
    name: 'router-plugin/concurrent-tests',
    files: concurrentTests.map((file) => `tests/${file}`),
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'vitest',
              importNames: ['it', 'onTestFailed', 'onTestFinished', 'test'],
              message,
            },
            { name: '@tanstack/compiler-test-utils/test-end', message },
            {
              name: '@tanstack/compiler-test-utils/diagnostic-channel',
              allowImportNames: [
                'ChannelDiagnostic',
                'DiagnosticChannel',
                'expectNoProblems',
                'problems',
              ],
              message,
            },
            {
              name: '@tanstack/compiler-test-utils/build-harness',
              allowImportNames: ['createApp'],
              message,
            },
          ],
          patterns: [
            {
              group: [
                ...serialModules.map((name) => `**/${name}`),
                '!@tanstack/**',
              ],
              message,
            },
            ...Object.entries(serialExports).map(([name, importNames]) => ({
              group: [`**/${name}`, '!@tanstack/**'],
              importNames,
              message,
            })),
          ],
        },
      ],
    },
  },
]
