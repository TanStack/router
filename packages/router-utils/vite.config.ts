import { defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'
import { yukuTypesForCjs } from './src/yuku-cjs-declarations'

const config = defineConfig({
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    // the compiler's self-checks (`src/compiler/self-checks.ts`) are on for
    // every compile of the tests: outputs verified, invariants throw
    env: { TSR_COMPILER_VERIFY: process.env.TSR_COMPILER_VERIFY ?? '1' },
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    tsconfigPath: './tsconfig.build.json',
    entry: ['./src/index.ts', './src/compiler/index.ts', './src/syntax.ts'],
    srcDir: './src',
    beforeWriteDeclarationFile: yukuTypesForCjs,
  }),
)
