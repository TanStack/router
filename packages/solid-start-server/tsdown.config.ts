import solid from 'vite-plugin-solid'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: './src/index.tsx',
  cjs: false,
  plugins: [solid({ solid: { generate: 'ssr' } })],
})
