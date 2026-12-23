import solid from 'vite-plugin-solid'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: ['./src/index.tsx', './src/Hydrate.tsx', './src/hydration.ts'],
  cjs: false,
  plugins: [solid()],
})
