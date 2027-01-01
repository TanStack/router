import { expect, test } from 'vitest'
import { createViteDefineConfig } from '../src/vite/planning'

function shellEnv(command: 'serve' | 'build', spaEnabled: boolean) {
  const define = createViteDefineConfig({
    command,
    mode: undefined,
    serverFnBase: '/_serverFn',
    routerBasepath: '/',
    spaEnabled,
    devSsrStylesEnabled: false,
    devSsrStylesBasepath: '/',
    inlineCssEnabled: false,
    staticNodeEnv: false,
    disableCsrfMiddlewareWarning: false,
  })
  return define['process.env.TSS_SHELL']
}

// The built server can run where the environment variables of the build do not
// exist, so the build has to tell it that the prerenderer asks for a shell.
test('a server that is built in SPA mode knows about its shell', () => {
  expect(shellEnv('build', true)).toBe('"request"')
  expect(shellEnv('build', false)).toBe('"false"')
  expect(shellEnv('serve', true)).toBe('"true"')
  expect(shellEnv('serve', false)).toBe('"false"')
})
