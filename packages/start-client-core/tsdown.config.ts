import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.tsx',
    './src/client/index.ts',
    './src/client-rpc/index.ts',
    './src/hydration/constants.ts',
    './src/hydration.ts',
    './src/hydration/runtime.ts',
    './src/fake-entries/start.ts',
    './src/fake-entries/router.ts',
    './src/empty-plugin-adapters.ts',
    './src/empty-deployment-metadata.ts',
  ],
})
