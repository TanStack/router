// @ts-check

import rootConfig, { compilerSourceConfig } from '../../eslint.config.js'
import concurrentTests from './tests/concurrent-tests.json' with { type: 'json' }
import noncompilerTests from './tests/noncompiler-tests.json' with { type: 'json' }

/**
 * Serial only (TEST-TOOLS-DESIGN.md, Decision B): what registers a close
 * with Vitest's global hooks closes with whichever test runs, and what
 * changes the process under every test running at once (R9: capturing what
 * it prints, its `NODE_ENV`). The concurrent files (`integration-concurrent`)
 * use none of it: Vitest's `onTestFinished` and `onTestFailed`,
 * compiler-test-utils' `test-end`, and these modules (paths under `tests/`):
 * the ones that register, and the modules that import one of them.
 */
const serialModules = [
  'build-start',
  'dev-server',
  'hydrate-helpers',
  'importProtection/original-location',
  'importProtection/start-apps',
  'integration/hydrate-build-cases',
  'integration/hydrate-dev-edits',
  'integration/importProtection/allow-import-cases',
  'integration/importProtection/asset-query-app',
  'integration/importProtection/client-pages',
  'integration/importProtection/dropped-imports-apps',
  'integration/importProtection/hosts',
  'integration/importProtection/kept-importer-cases',
  'integration/importProtection/reported-location-app',
  'integration/importProtection/served-verdict-app',
  'integration/route-assets-cases',
  'integration/route-css-cases',
  'integration/route-edits-after-tree-rebuild',
  'integration/route-error-apps',
  'integration/rsbuild/route-set-reload-app',
  'integration/rsbuild/worker-warning-apps',
  'integration/rsc-warning-app',
  'integration/split-wrapped-values-cases',
  'integration/start-build-builder-shapes-cases',
  'integration/start-build-settlement-app',
  'integration/start-build-watch-cases',
  'integration/start-compose-app',
  'integration/start-router-server-only-switch',
  'render',
  'rsbuild-dev-server',
  'test-page',
]

const inTests = (/** @type {Array<string>} */ files) =>
  files.map((file) => `tests/${file}`)

const message =
  'Serial only: concurrent files share what a beforeAll opened, and capture nothing process-wide.'

export default [
  ...rootConfig,
  ...compilerSourceConfig,
  {
    // Main's tests of features that are not compilers, unchanged from main,
    // which does not lint its tests (`test:noncompiler` runs them).
    ignores: inTests(noncompilerTests),
  },
  {
    files: inTests(concurrentTests),
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'vitest',
              importNames: ['onTestFinished', 'onTestFailed'],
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
          ],
          patterns: [
            {
              regex: `^\\.{1,2}/(.*/)?(${serialModules
                .map((module) => module.split('/').at(-1))
                .join('|')})$`,
              message,
            },
          ],
        },
      ],
    },
  },
]
