import {
  nativeClassFields,
  packageConfig,
} from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.tsx',
    './src/index.rsc.ts',
    './src/index.dev.tsx',
    './src/ssr/client.ts',
    './src/ssr/server.ts',
  ],
  cjs: true,
  plugins: [nativeClassFields(/[\\/]CatchBoundary\.tsx$/)],
})
