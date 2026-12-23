import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.tsx',
    './src/createServerRpc.ts',
    './src/createSsrRpc.ts',
    './src/request-response.ts',
    './src/constants.ts',
    './src/virtual-modules.ts',
    './src/fake-start-server-fn-resolver.ts',
    './src/empty-plugin-adapters.ts',
  ],
  cjs: false,
})
