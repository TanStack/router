// @ts-check

import pluginReact from '@eslint-react/eslint-plugin'
import pluginReactHooks from 'eslint-plugin-react-hooks'
import rootConfig from '../../eslint.config.js'
import concurrentTests from './tests/concurrent-tests.json' with { type: 'json' }

/**
 * Serial only (TEST-TOOLS-DESIGN.md, Decision B): what registers a close with
 * Vitest's global hooks, on whichever test runs. The concurrent files, and
 * every helper module (any of them may be imported by a concurrent file), use
 * none of it: Vitest's global `test`, `it` and hooks, compiler-test-utils'
 * `test-end`, `rsc-serial.ts`, and the suite of `rsc-css-rsbuild-rows.ts`, by
 * any spelling or dynamic import.
 */
const serialModules = [
  'tests/integration/rsc-serial.ts',
  'tests/integration/rsc-css-rsbuild-rows.ts',
]

/**
 * Process-wide (TEST-TOOLS-DESIGN.md R9): what changes the process under
 * every test running at once: capturing what it prints, its `NODE_ENV`, its
 * working directory. The same files use none of it, but the build and preview openers of `rsc-app.ts` their one `aroundAll` calls.
 */
const processWide =
  'Process-wide: a concurrent test shares the process. Capture what is printed, set NODE_ENV or change directory in a serial file, or in an opener an aroundAll awaits.'
const processWidePaths = [
  {
    // (its channel, matchers and types are not: what captures is)
    name: '@tanstack/compiler-test-utils/diagnostic-channel',
    allowImportNames: [
      'ChannelDiagnostic',
      'DiagnosticChannel',
      'expectNoProblems',
      'problems',
    ],
    message: processWide,
  },
  {
    // (an app directory is not: builds and NODE_ENV are)
    name: '@tanstack/compiler-test-utils/build-harness',
    allowImportNames: ['createApp'],
    message: processWide,
  },
]
const processWideSyntax = [
  {
    selector:
      "CallExpression[callee.object.name='process'][callee.property.name='chdir']",
    message: processWide,
  },
  {
    // (\x2f for the slash: a selector's regex ends at its first `/`)
    selector:
      'ImportExpression[source.value=/compiler-test-utils\\x2f(diagnostic-channel|build-harness)/]',
    message: processWide,
  },
]
const processWideProperties = [
  'error',
  { object: 'vi', property: 'spyOn', message: processWide },
  { object: 'vi', property: 'stubEnv', message: processWide },
]

/**
 * A call of `names` inside a test's body (`test(…)`, `it(…)`, `test.each(…)(…)`,
 * not `test.beforeAll`/`aroundAll`): a file hook may open these (R9), a
 * concurrent test may not.
 */
const inTestBody = (/** @type {Array<string>} */ names) => ({
  selector: `:matches(CallExpression[callee.name=/^(test|it)$/], CallExpression[callee.object.name=/^(test|it)$/][callee.property.name!=/^(before|after|around)/], CallExpression[callee.callee.object.name=/^(test|it)$/]) CallExpression[callee.name=/^(${names.join('|')})$/]`,
  message: `${processWide} (In a test body: a file hook may.)`,
})
/** The openers of `rsc-app.ts` that build, serve a build or change directory. */
const rscOpenersInTestBody = inTestBody([
  'failedRscBuild',
  'openRscBuild',
  'openRscPreviewServer',
  'openRscRsbuildDevServer',
  'openRscRsbuildPreviewServer',
])
const serialOnly =
  "Serial only: registers its close with Vitest's global onTestFinished. Concurrent files use the fixtures of ./test; helper modules open with the open* openers of ./rsc-app."
const noSerialImports = (/** @type {Array<object>} */ more = []) => [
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
      ...more,
    ],
    patterns: [
      {
        group: [
          '**/rsc-serial',
          '**/rsc-serial.*',
          '**/rsc-css-rsbuild-rows',
          '**/rsc-css-rsbuild-rows.*',
        ],
        message: serialOnly,
      },
    ],
  },
]
const serialImportExpression = {
  selector:
    'ImportExpression[source.value=/vitest|test-end|rsc-serial|rsc-css-rsbuild-rows/]',
  message: serialOnly,
}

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
    name: 'react-start-rsc/no-serial-openers',
    files: ['tests/integration/!(*.test).ts'],
    ignores: serialModules,
    rules: {
      'no-restricted-imports': noSerialImports(processWidePaths),
      'no-restricted-properties': processWideProperties,
      'no-restricted-syntax': [
        'error',
        ...processWideSyntax,
        rscOpenersInTestBody,
        serialImportExpression,
      ],
    },
  },
  {
    // The build and preview openers of the concurrent files' one
    // `aroundAll` (R9): they run alone in the process
    files: ['tests/integration/rsc-app.ts'],
    rules: {
      'no-restricted-imports': noSerialImports(),
      'no-restricted-syntax': ['error', serialImportExpression],
    },
  },
  {
    // (static imports only: what a dynamic one loads is not checked)
    name: 'react-start-rsc/concurrent-tests',
    files: concurrentTests,
    rules: {
      'no-restricted-imports': noSerialImports(processWidePaths),
      'no-restricted-properties': processWideProperties,
      'no-restricted-syntax': [
        'error',
        ...processWideSyntax,
        rscOpenersInTestBody,
        { selector: 'ImportExpression', message: serialOnly },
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
