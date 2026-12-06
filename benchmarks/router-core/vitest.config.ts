import { defineConfig } from 'vitest/config'
import codspeedPlugin from '@codspeed/vitest-plugin'
import { cpuSimulationExecArgv } from '../cpu-simulation.ts'

export default defineConfig({
  // Select `@tanstack/router-core/isServer`'s `browser` export (`isServer === false`)
  // in both Vite's SSR module graph (for setup/bench files) and native Node ESM
  // workers (via `--conditions=browser` + `test.server.deps.external`). Externalizing
  // the built workspace packages lets Node execute their native ESM directly without
  // Vitest's module-runner export getter overhead.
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
