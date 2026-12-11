import { defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'

const config = defineConfig({
  define: {
    __TSR_VERSION__: JSON.stringify(packageJson.version),
  },
  build: {
    rolldownOptions: {
      onLog(level, log, handler) {
        // native-init reads `import.meta` only when `__dirname` is undefined,
        // which never happens in the CommonJS build.
        if (
          log.code === 'EMPTY_IMPORT_META' &&
          log.id?.endsWith('/src/native-init.ts')
        ) {
          return
        }
        handler(level, log)
      },
    },
  },
  test: {
    name: '@tanstack/router-cli',
    environment: 'node',
    watch: false,
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    tsconfigPath: './tsconfig.build.json',
    entry: './src/index.ts',
    srcDir: './src',
  }),
)
