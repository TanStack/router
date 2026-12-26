import { readFile } from 'node:fs/promises'
import {
  nativeClassFields,
  packageConfig,
} from '../../scripts/tsdown-config.js'
import minifyScriptPlugin from './vite-minify-plugin.ts'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/ssr/client.ts',
    './src/ssr/server.ts',
    './src/scroll-restoration-script/client.ts',
    './src/scroll-restoration-script/server.ts',
    './src/isServer/server.ts',
    './src/isServer/client.ts',
    './src/isServer/development.ts',
  ],
  cjs: true,
  plugins: [
    nativeClassFields(/[\\/]router\.ts$/),
    {
      // Vite ignores the query when it loads a file. Rolldown does not.
      name: 'load-script-string',
      load: {
        filter: { id: /\?script-string$/ },
        async handler(id) {
          return {
            code: await readFile(id.replace('?script-string', ''), 'utf8'),
            moduleType: 'js',
          }
        },
      },
    },
    minifyScriptPlugin(),
  ],
})
