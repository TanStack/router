import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { checkReactCompiler } from '../../react-compiler'

const compiler =
  process.env.E2E_REACT_COMPILER === '1' &&
  checkReactCompiler('Home', 'Counter')

export default defineConfig({
  build: { outDir: process.env.E2E_DIST_DIR ?? 'dist-vite-ssr' },
  plugins: [
    tanstackStart(),
    viteReact(),
    compiler && babel({ presets: [reactCompilerPreset(compiler.options)] }),
    compiler && compiler.check,
  ],
})
