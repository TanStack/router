import packageJson from './package.json' with { type: 'json' }
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: './src/index.ts',
  cjs: true,
  define: { __TSR_VERSION__: JSON.stringify(packageJson.version) },
})
