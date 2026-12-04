// App modules importing `node-only-pkg`, which has only a `node` export the client cannot resolve.
import { loadMarker } from '@tanstack/compiler-test-utils/importers'

export const nodeOnlyMark = 'MARK_NODE_ONLY'

export const nodeOnlyPackage = {
  'node_modules/node-only-pkg/package.json': JSON.stringify({
    name: 'node-only-pkg',
    version: '1.0.0',
    type: 'module',
    exports: { node: './i.js' },
  }),
  'node_modules/node-only-pkg/i.js': `${loadMarker('node-only-pkg')}export const readSecret = () => '${nodeOnlyMark} secret'
export const version = '${nodeOnlyMark} version'
`,
}

const serverFn = `import { createServerFn } from '@tanstack/react-start'\n`

/** The client keeps only `Config`, a type. */
export const typeRemainder = `${serverFn}import { readSecret, Config } from 'node-only-pkg'
export const getSecret = createServerFn().handler(() => readSecret())
export function show(c: Config) {
  return typeof c
}
`

export const keptWhole = `import { readSecret } from 'node-only-pkg'
export const show = () => readSecret()
`

export const valueRemainder = `${serverFn}import { readSecret, version } from 'node-only-pkg'
export const getSecret = createServerFn().handler(() => readSecret())
export const show = () => version
`

export const aliasedReexport = `export { readSecret as read, type Config, version } from 'node-only-pkg'
`

export const deniedPackage = { client: { specifiers: ['node-only-pkg'] } }
