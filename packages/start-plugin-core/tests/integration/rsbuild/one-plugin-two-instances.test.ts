// One Start plugin object in the configs of two Rsbuild instances (a program
// building two apps in a row): each instance builds its own app (R126: Start's
// state is per `setup`).
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { expect, test } from 'vitest'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { documentRootFile, routerFile } from '../../request-probe'
import { startRuntimeLinks } from '../../build-harness'

/** Builds the apps in `roots`, in order, with one Start plugin object. */
const program = (
  roots: Array<string>,
) => `import { createRsbuild } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { tanstackStart } from '@tanstack/react-start/plugin/rsbuild'
const start = tanstackStart()
for (const root of ${JSON.stringify(roots)}) {
  const rsbuild = await createRsbuild({
    cwd: root,
    rsbuildConfig: { root, logLevel: 'silent', plugins: [pluginReact(), start] },
  })
  const result = await rsbuild.build()
  await result.close()
}
`

const app = (mark: string) =>
  closeAtEnd(
    () =>
      createApp({
        dir: path.dirname(fileURLToPath(import.meta.url)),
        prefix: '.one-plugin-two-instances-',
        packageJson: { name: 'app', private: true, type: 'module' },
        symlinks: startRuntimeLinks(),
        files: {
          'src/router.ts': routerFile('@tanstack/react-router'),
          'src/routes/__root.tsx': documentRootFile,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <main>${mark}</main> })
`,
          'tsconfig.json': JSON.stringify({
            compilerOptions: { jsx: 'react-jsx' },
          }),
        },
      }),
    (opened) => opened.dispose(),
  )

/** The text of the JavaScript files under `dir`. */
function scripts(dir: string): string {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.[cm]?js$/.test(entry.name))
    .map((entry) =>
      readFileSync(path.join(entry.parentPath, entry.name), 'utf8'),
    )
    .join('\n')
}

test('the second instance builds its own app', async () => {
  const first = await app('MARK_FIRST_APP')
  const second = await app('MARK_SECOND_APP')
  await runNodeProgram(program([first.root, second.root]), {
    cwd: second.root,
    env: { ...process.env, NODE_ENV: 'production' },
    timeout: 90_000,
  })
  const server = scripts(path.join(second.root, 'dist/server'))
  expect(
    ['MARK_FIRST_APP', 'MARK_SECOND_APP'].filter((mark) =>
      server.includes(mark),
    ),
  ).toEqual(['MARK_SECOND_APP'])
})
