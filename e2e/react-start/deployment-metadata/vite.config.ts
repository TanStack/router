import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { deploymentMetadata } from './src/deployment-metadata.config'
import type { Plugin } from 'vite'

const outDir = process.env.E2E_DIST_DIR ?? 'dist'
const withDeploymentMetadata = process.env.E2E_DEPLOYMENT_METADATA !== 'off'
const withRenderBuiltUrl = process.env.E2E_RENDER_BUILT_URL === 'on'

function fakeDeploymentProvider(): Plugin {
  return {
    name: 'e2e-fake-deployment-provider',
    api: {
      'vite/deploymentMetadata': {
        id: 'e2e-fake-deployment-provider',
        getMetadata: () => [
          { id: 'VDM0001', version: 1, ...deploymentMetadata, enable() {} },
        ],
      },
    },
  }
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  build: {
    outDir,
    // force url for asset tests
    assetsInlineLimit: 0,
  },
  // Vite skips plugin renderBuiltUrl hooks when this option is set.
  experimental: withRenderBuiltUrl
    ? { renderBuiltUrl: () => undefined }
    : undefined,
  plugins: [
    withDeploymentMetadata && fakeDeploymentProvider(),
    tanstackStart({
      pages: [{ path: '/static' }],
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
      },
    }),
    viteReact(),
  ],
})
