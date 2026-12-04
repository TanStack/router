// @ts-check

import pluginReact from '@eslint-react/eslint-plugin'
import pluginReactHooks from 'eslint-plugin-react-hooks'
import rootConfig from '../../eslint.config.js'
import concurrentTests from './tests/concurrent-tests.json' with { type: 'json' }

/**
 * Serial only (TEST-TOOLS-DESIGN.md, Decision B): what registers a close with
 * Vitest's global hooks, on whichever test runs, and what captures what the
 * process prints (R9). The concurrent files use none of it: Vitest's global
 * `test`, `it` and hooks, compiler-test-utils' `test-end`, `rsc-serial.ts`,
 * and the suite of `rsc-css-rsbuild-rows.ts`.
 */
const serialOnly =
  'Serial only: concurrent files use the fixtures of ./test, and capture nothing process-wide.'

export default [
  ...rootConfig,
  {
    ...pluginReact.configs.recommended,
    files: ['**/*.{ts,tsx}'],
  },
  {
    plugins: {
      'react-hooks': pluginReactHooks,
    },
    rules: {
      '@eslint-react/no-unstable-context-value': 'off',
      '@eslint-react/no-unstable-default-props': 'off',
      '@eslint-react/dom/no-missing-button-type': 'off',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/rules-of-hooks': 'error',
    },
  },
  {
    name: 'react-start-rsc/import-boundaries',
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tanstack/start-server-core',
              message:
                'Import from a dedicated @tanstack/start-server-core subpath to avoid pulling the full server barrel into the RSC module graph.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ImportExpression[source.value='@tanstack/start-server-core']",
          message:
            'Dynamically import a dedicated @tanstack/start-server-core subpath instead of the root barrel.',
        },
      ],
    },
  },
  {
    name: 'react-start-rsc/concurrent-tests',
    files: concurrentTests,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'vitest',
              importNames: ['it', 'onTestFailed', 'onTestFinished', 'test'],
              message: serialOnly,
            },
            {
              name: '@tanstack/compiler-test-utils/test-end',
              message: serialOnly,
            },
            {
              name: '@tanstack/compiler-test-utils/diagnostic-channel',
              allowImportNames: [
                'ChannelDiagnostic',
                'DiagnosticChannel',
                'expectNoProblems',
                'problems',
              ],
              message: serialOnly,
            },
          ],
          patterns: [
            {
              group: ['**/rsc-serial', '**/rsc-css-rsbuild-rows'],
              message: serialOnly,
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/__tests__/**'],
    rules: {
      '@typescript-eslint/no-unnecessary-condition': 'off',
    },
  },
]
