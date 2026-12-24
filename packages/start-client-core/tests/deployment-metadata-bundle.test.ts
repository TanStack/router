// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { build } from 'vite'
import type { Rolldown } from 'vite'

const DEPLOYMENT_METADATA_ID = '#tanstack-start-deployment-metadata'
const RESOLVED_DEPLOYMENT_METADATA_ID = `\0${DEPLOYMENT_METADATA_ID}`

const createClientRpcPath = fileURLToPath(
  new URL('../src/client-rpc/createClientRpc.ts', import.meta.url),
)

const IDENTIFIER = '[A-Za-z_$][\\w$]*'

const CARRIER_CODE = {
  header: new RegExp(
    `\\.set\\(${IDENTIFIER}\\.name, ?${IDENTIFIER}\\.value\\)`,
    'g',
  ),
  query: new RegExp(
    `\`\\$\\{${IDENTIFIER}\\}\\?\\$\\{${IDENTIFIER}\\.query\\}\``,
    'g',
  ),
}

function countMatches(code: string, pattern: RegExp): number {
  return [...code.matchAll(pattern)].length
}

async function bundleCreateClientRpc(deploymentMetadataModule: string) {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      'process.env.TSS_SERVER_FN_BASE': JSON.stringify('/_serverFn/'),
    },
    plugins: [
      {
        name: 'deployment-metadata-module',
        enforce: 'pre',
        resolveId(id) {
          return id === DEPLOYMENT_METADATA_ID
            ? RESOLVED_DEPLOYMENT_METADATA_ID
            : undefined
        },
        load(id) {
          return id === RESOLVED_DEPLOYMENT_METADATA_ID
            ? deploymentMetadataModule
            : undefined
        },
      },
    ],
    build: {
      write: false,
      minify: true,
      lib: { entry: createClientRpcPath, formats: ['es'] },
      rolldownOptions: {
        external: (id) =>
          id !== DEPLOYMENT_METADATA_ID &&
          !id.startsWith('.') &&
          !id.startsWith('/') &&
          !id.startsWith('\0'),
      },
    },
  })

  const [result] = Array.isArray(output) ? output : [output]

  return (result as Rolldown.RolldownOutput).output
    .filter((chunk) => chunk.type === 'chunk')
    .map((chunk) => chunk.code)
    .join('\n')
}

describe('createClientRpc deployment metadata bundle', () => {
  it('keeps the carrier code when the carriers are not known at build time', async () => {
    const code = await bundleCreateClientRpc(
      [
        'export const subresourceCarrier = globalThis.__subresourceCarrier ?? null',
        'export const navigationCarrier = globalThis.__navigationCarrier ?? null',
        'export const fetchCarrier = globalThis.__fetchCarrier ?? null',
      ].join('\n'),
    )

    expect(countMatches(code, CARRIER_CODE.header)).toBe(1)
    expect(countMatches(code, CARRIER_CODE.query)).toBe(2)
  })

  it('drops the carrier code when the generated module is null', async () => {
    const code = await bundleCreateClientRpc(
      [
        'export const subresourceCarrier = null',
        'export const navigationCarrier = null',
        'export const fetchCarrier = null',
      ].join('\n'),
    )

    expect(code).toContain('x-tsr-serverFn')
    expect(countMatches(code, CARRIER_CODE.header)).toBe(0)
    expect(countMatches(code, CARRIER_CODE.query)).toBe(0)
  })
})
