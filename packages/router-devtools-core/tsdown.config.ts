import { readFile } from 'node:fs/promises'
import solid from '@solidjs/vite-plugin'
import { transform } from 'esbuild'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: './src/index.tsx',
  cjs: true,
  unbundle: false,
  // The devtools ship their own Solid 2, everything else is external.
  deps: { neverBundle: [/^@tanstack\//, 'csstype'], onlyBundle: false },
  // tsdown builds CommonJS for Node, which would bundle Solid's server build.
  inputOptions: { platform: 'neutral' },
  plugins: [
    solid(),
    {
      // The library output is not minified, but the styles are inlined as a
      // string that consumers' minifiers cannot shrink, so minify them here.
      name: 'inline-css',
      load: {
        filter: { id: /\.css\?inline$/ },
        async handler(id) {
          const css = await readFile(id.replace('?inline', ''), 'utf8')
          const { code } = await transform(css, { loader: 'css', minify: true })
          return {
            code: `export default ${JSON.stringify(code)}`,
            moduleType: 'js',
          }
        },
      },
    },
  ],
})
