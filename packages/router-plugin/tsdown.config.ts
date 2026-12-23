import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/context.ts',
    './src/vite.ts',
    './src/rspack.ts',
    './src/webpack.ts',
    './src/esbuild.ts',
  ],
  cjs: true,
})
