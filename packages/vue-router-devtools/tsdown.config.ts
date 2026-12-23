import vueJsx from '@vitejs/plugin-vue-jsx'
import { packageConfig } from '../../scripts/tsdown-config.js'

export default packageConfig({
  entry: ['./src/index.tsx'],
  cjs: false,
  plugins: [vueJsx()],
})
