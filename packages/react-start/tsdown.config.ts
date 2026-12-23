import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/default-entry/server.ts',
    './src/client.tsx',
    './src/hydration.ts',
    './src/client-rpc.ts',
    './src/server.tsx',
    './src/server.rsc.ts',
    './src/server-rpc.ts',
    './src/ssr-rpc.ts',
    './src/rsc.tsx',
    './src/rsc.rsc.ts',
    './src/rsc/serialization/server.ts',
    './src/rsc/serialization/client.ts',
    './src/rsbuild/browser-decode.ts',
    './src/rsbuild/ssr-decode.ts',
    './src/plugin/rsbuild.ts',
    './src/plugin/vite.ts',
    './src/server-only.ts',
    './src/client-only.ts',
  ],
  cjs: false,
  copy: {
    from: 'src/default-entry/*.{ts,tsx}',
    to: 'dist/plugin/default-entry',
  },
})
