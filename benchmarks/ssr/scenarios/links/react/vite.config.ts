import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { createLinkPerformanceConfig } from '../../../../client-nav/link-performance/config'
import { cpuSimulationExecArgv } from '../../../../cpu-simulation'

const config = createLinkPerformanceConfig('ssr-preload')

export default defineConfig({
  ...config,
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: {
    ...config.build,
    outDir: './dist/server',
    rolldownOptions: {
      ...config.build?.rolldownOptions,
      output: { entryFileNames: 'server.js' },
    },
  },
  test: {
    name: '@benchmarks/ssr links (react)',
    environment: 'node',
    execArgv: cpuSimulationExecArgv(),
    isolate: true,
    watch: false,
    server: { deps: { external: [/\/links\/react\/dist\//] } },
  },
})
