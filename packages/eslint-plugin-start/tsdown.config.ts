import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: './src/index.ts',
  cjs: true,
  tsconfig: 'tsconfig.json',
})
