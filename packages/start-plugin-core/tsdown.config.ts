import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/utils.ts',
    './src/vite/index.ts',
    './src/rsbuild/index.ts',
    './src/rsbuild/types.ts',
    './src/rsbuild/client-nonce.ts',
    './src/rsbuild/import-protection-loader.ts',
    './src/rsbuild/mock-loader.ts',
    './src/rsbuild/mock.ts',
    './src/rsbuild/start-compiler-metadata-loader.ts',
  ],
})
