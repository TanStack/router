import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { checkReactCompiler } from '../../react-compiler'

const compiler =
  process.env.E2E_REACT_COMPILER === '1' && checkReactCompiler('ProductLinks')

export default defineConfig({
  build: { outDir: process.env.E2E_DIST_DIR ?? 'dist-vite-preview' },
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      codeSplittingOptions: {
        defaultBehavior: [['loader'], ['component']],
      },
    }),
    react(),
    compiler && babel({ presets: [reactCompilerPreset(compiler.options)] }),
    compiler && compiler.check,
  ],
})
