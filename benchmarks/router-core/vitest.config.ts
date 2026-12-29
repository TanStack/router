import { defineConfig } from 'vitest/config'
import codspeedPlugin from '@codspeed/vitest-plugin'
import { cpuSimulationExecArgv } from '../cpu-simulation.ts'

export default defineConfig({
  // Select the client export in both Vite and the native ESM worker.
  ssr: {
    resolve: {
      conditions: ['browser'],
    },
  },
  plugins: [
    !!(process.env.VITEST && process.env.WITH_INSTRUMENTATION) &&
      codspeedPlugin(),
  ],
  test: {
    name: '@benchmarks/router-core',
    watch: false,
    environment: 'node',
    setupFiles: ['./setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    isolate: true,
    execArgv: ['--conditions=browser', ...cpuSimulationExecArgv()],
    server: {
      deps: {
        external: [
          /@tanstack\/(router-core|history|store)/,
          /packages\/(router-core|history)\/dist/,
        ],
      },
    },
    benchmark: {
      include: ['./*.bench.ts'],
    },
  },
})
