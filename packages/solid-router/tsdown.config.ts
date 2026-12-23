import solid from 'vite-plugin-solid'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: [
    './src/index.tsx',
    './src/index.dev.tsx',
    './src/ssr/client.ts',
    './src/ssr/server.ts',
  ],
  cjs: true,
  plugins: [solid()],
})
