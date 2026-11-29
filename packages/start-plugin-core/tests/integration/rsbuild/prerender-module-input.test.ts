// An Rsbuild prerendering build started by a `node --input-type=module` program writes the page.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { expect, test } from 'vitest'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { documentRootFile, routerFile } from '../../request-probe'
import { startRuntimeLinks } from '../../build-harness'

/** Builds the app in directory `root`. */
const program = (
  root: string,
) => `import { createRsbuild, loadConfig } from '@rsbuild/core'
const { content } = await loadConfig({ cwd: ${JSON.stringify(root)} })
const rsbuild = await createRsbuild({ cwd: ${JSON.stringify(root)}, rsbuildConfig: content })
const result = await rsbuild.build()
await result.close()
`

// The second builds the app from its parent directory: Start reads its output
// directories from the app's root, not the working directory.
test.each([
  { name: 'started from module-mode input', parent: false },
  { name: 'from another working directory', parent: true },
])('a build $name prerenders the page', async ({ parent }) => {
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: path.dirname(fileURLToPath(import.meta.url)),
        prefix: '.prerender-module-input-',
        packageJson: { name: 'app', private: true, type: 'module' },
        symlinks: startRuntimeLinks(),
        files: {
          'rsbuild.config.mjs': `import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { tanstackStart } from '@tanstack/react-start/plugin/rsbuild'
export default defineConfig({
  plugins: [
    pluginReact(),
    tanstackStart({
      pages: [{ path: '/' }],
      prerender: { enabled: true, autoStaticPathsDiscovery: false, crawlLinks: false },
    }),
  ],
})
`,
          'src/router.ts': routerFile('@tanstack/react-router'),
          'src/routes/__root.tsx': documentRootFile,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>PRERENDERED_PAGE</main>
}
`,
          'tsconfig.json': JSON.stringify({
            compilerOptions: { jsx: 'react-jsx' },
          }),
        },
      }),
    (opened) => opened.dispose(),
  )
  await runNodeProgram(program(app.root), {
    cwd: parent ? path.dirname(app.root) : app.root,
    env: { ...process.env, NODE_ENV: 'production' },
    timeout: 60_000,
  })
  expect(
    readFileSync(path.join(app.root, 'dist/client/index.html'), 'utf8').match(
      /<main>(.*?)<\/main>/,
    )?.[1],
  ).toBe('PRERENDERED_PAGE')
})
