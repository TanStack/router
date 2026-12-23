import vueJsx from '@vitejs/plugin-vue-jsx'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.ts',
    './src/default-entry/server.ts',
    './src/client.tsx',
    './src/client-rpc.ts',
    './src/ssr-rpc.ts',
    './src/server-rpc.ts',
    './src/server.tsx',
    './src/plugin/rsbuild.ts',
    './src/plugin/vite.ts',
    './src/server-only.ts',
    './src/client-only.ts',
  ],
  cjs: false,
  plugins: [vueJsx()],
  copy: {
    from: 'src/default-entry/*.{ts,tsx}',
    to: 'dist/plugin/default-entry',
  },
})
