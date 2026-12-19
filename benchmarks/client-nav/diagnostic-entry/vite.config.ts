import { defineConfig } from 'vitest/config'
import codspeedPlugin from '@codspeed/vitest-plugin'
import { cpuSimulationExecArgv } from '../../cpu-simulation'

export default defineConfig({
  root: import.meta.dirname,
  plugins: [codspeedPlugin()],
  test: {
    execArgv: cpuSimulationExecArgv(),
    testTimeout: 180000,
    benchmark: { include: ['startup.bench.ts'] },
    environment: 'node',
    watch: false,
  },
})
