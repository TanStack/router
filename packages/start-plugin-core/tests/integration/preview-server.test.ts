import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { build, preview } from 'vite'
import { expect, test } from 'vitest'
import { previewServerPlugin } from '../../src/vite/preview-server-plugin/plugin'

test('preview serves a request through the hashed server entry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tss-preview-'))
  try {
    const input = join(root, 'server.js')
    await writeFile(
      input,
      'export default { fetch(request) { return new Response(new URL(request.url).pathname) } }',
    )
    const serverBuild = {
      outDir: join(root, 'dist/server'),
      rolldownOptions: {
        input,
        output: { entryFileNames: '[name]-[hash].mjs' },
      },
    }
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      build: { ...serverBuild, ssr: true },
    })
    const server = await preview({
      root,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      environments: { ssr: { build: serverBuild } },
      plugins: [previewServerPlugin()],
      preview: { host: '127.0.0.1', port: 0 },
    })
    try {
      const url = server.resolvedUrls?.local[0]
      if (!url) {
        throw new Error('Preview server did not start')
      }
      const response = await fetch(new URL('/rendered', url))
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('/rendered')
    } finally {
      await server.close()
    }
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})
