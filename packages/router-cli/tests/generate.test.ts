/**
 * The generator that `tsr generate` runs, in its own Node process as the CLI
 * loads it (CommonJS), on an app in a temporary directory.
 */
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { expect, onTestFinished, test } from 'vitest'

// Bug: `tsr generate` printed Node's warning "Accessing non-existent property
// 'replaceRouteChunk' of module exports inside circular dependency".
// Source: the generator's `@tanstack/router-core/tooling` import loaded the
// path helpers' `utils`, whose server `isServer` entry re-exports the server
// route loader, entering the `load-client` ↔ `router` cycle from its middle.
// Impact: every generate outside `NODE_ENV=production` warned.
test('generating a route tree prints no warning', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tsr-generate-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  await mkdir(path.join(root, 'src/routes'), { recursive: true })
  await writeFile(
    path.join(root, 'src/routes/__root.tsx'),
    `import { createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute()
`,
  )
  const script = `
const { Generator, getConfig } = require('@tanstack/router-generator')
const root = process.argv[1]
new Generator({ config: getConfig({ disableLogging: true }, root), root }).run()
`
  const { NODE_ENV: _, ...env } = process.env
  const { stderr } = await promisify(execFile)(
    process.execPath,
    ['-e', script, root],
    { cwd: import.meta.dirname, env },
  )

  expect(stderr).toBe('')
  expect(
    await readFile(path.join(root, 'src/routeTree.gen.ts'), 'utf8'),
  ).toContain(`'./routes/__root'`)
})
