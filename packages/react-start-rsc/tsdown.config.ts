import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/index.rsc.ts',
    './src/serialization.client.ts',
    './src/serialization.server.ts',
    './src/plugin/rscCssTransform.ts',
    './src/plugin/vite.ts',
    './src/entry/rsc.tsx',
    './src/rsbuild/ssr-decode.ts',
    './src/rsbuild/browser-decode.ts',
  ],
  cjs: false,
  tsconfig: 'tsconfig.json',
  copy: { from: 'src/entry/*.{ts,tsx}', to: 'dist/plugin/entry' },
})
