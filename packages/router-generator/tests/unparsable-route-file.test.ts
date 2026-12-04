/**
 * A route file that does not parse fails a cold run or a build, naming it; a
 * dev or watch session that knew its route keeps it and reports the file.
 */
import { writeFileSync } from 'node:fs'
import {
  mkdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { expect } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  Generator,
  createGeneratorSession,
  logging,
  replaceBackslash,
} from '../src'
import { configOf, fileRoute, rootRoute as rootRouteFile } from './app'
import { test as base } from './test'
import type { Logger } from '../src'

const test = base.extend('postsRoot', ({ createApp }) =>
  createApp({
    'src/routes/__root.tsx': rootRouteFile(),
    'src/routes/posts.tsx': fileRoute('/posts'),
  }),
)

function routeFiles(generator: Generator) {
  return [...generator.getRoutesByFileMap().keys()]
}

async function devSession(
  root: string,
  report: (error: unknown) => void = () => {},
) {
  const config = configOf(root)
  const generator = new Generator({ config, root })
  const session = createGeneratorSession({ generator: () => generator, report })
  await session.run()
  return { config, generator, session }
}

test('a cold generation with a route file that does not parse fails naming the file', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  await new Generator({ config: configOf(root), root }).run()
  const tree = path.join(root, 'src/routeTree.gen.ts')
  const committed = await readFile(tree, 'utf8')

  await writeFile(posts, 'export const Route = (')
  const generator = new Generator({ config: configOf(root), root })
  await expect(generator.run()).rejects.toThrow('posts.tsx')
  expect(await readFile(tree, 'utf8')).toBe(committed)
})

test('a route file an edit breaks in a running generator keeps its route and is reported', async ({
  postsRoot: root,
}) => {
  const config = configOf(root, { disableLogging: false })
  const posts = path.join(root, 'src/routes/posts.tsx')
  const generator = new Generator({ config, root })
  await generator.run()
  const tree = await readFile(config.generatedRouteTree, 'utf8')

  await writeFile(posts, 'export const Route = (')
  const { diagnostics } = await captureDiagnostics(() =>
    generator.run({ type: 'update', path: posts }),
  )
  const warning = expectDiagnostic(diagnostics, {
    severity: 'warning',
    file: posts,
    root,
    position: { line: 1 },
  })
  expect(warning.text).toContain('. The route tree keeps')
  expect(routeFiles(generator)).toContain(replaceBackslash(posts))
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
})

test('a dev server starting with a route file that does not parse reports it and keeps the committed tree', async ({
  postsRoot: root,
}) => {
  const config = configOf(root)
  await new Generator({ config, root }).run()
  const committed = await readFile(config.generatedRouteTree, 'utf8')

  const posts = path.join(root, 'src/routes/posts.tsx')
  await writeFile(posts, 'export const Route = (')
  const reports: Array<unknown> = []
  const generator = new Generator({ config, root })
  await createGeneratorSession({
    generator: () => generator,
    report: (error) => reports.push(error),
  }).run()
  expect(reports.map(String)).toEqual([expect.stringContaining('posts.tsx')])
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(committed)
})

test('a route file created broken in a dev session is left out with a warning, and other changes keep generating', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRouteFile(),
    'src/routes/index.tsx': fileRoute('/'),
    'src/routes/posts.tsx': fileRoute('/posts'),
  })
  const config = configOf(root, { disableLogging: false })
  const reports: Array<unknown> = []
  const generator = new Generator({ config, root })
  const session = createGeneratorSession({
    generator: () => generator,
    report: (error) => reports.push(error),
  })
  await session.run()

  const draft = path.join(root, 'src/routes/draft.tsx')
  await writeFile(draft, 'export const Route = (')
  const { diagnostics } = await captureDiagnostics(() =>
    session.run({ type: 'create', path: draft }),
  )
  const warning = expectDiagnostic(diagnostics, {
    severity: 'warning',
    file: draft,
    root,
    position: { line: 1 },
  })
  expect(warning.text).toContain(
    'is left out of the route tree until it parses',
  )
  expect(routeFiles(generator)).not.toContain(replaceBackslash(draft))

  const posts = path.join(root, 'src/routes/posts.tsx')
  await rm(posts)
  await captureDiagnostics(() => session.run({ type: 'delete', path: posts }))
  expect(reports).toEqual([])
  const tree = await readFile(config.generatedRouteTree, 'utf8')
  expect(tree).not.toContain('posts')
  expect(tree).not.toContain('draft')
  expect(routeFiles(generator)).toContain(
    replaceBackslash(path.join(root, 'src/routes/index.tsx')),
  )

  await writeFile(draft, fileRoute('/draft'))
  await session.run({ type: 'update', path: draft })
  expect(routeFiles(generator)).toContain(replaceBackslash(draft))
})

const brokenTrees: Array<[string, Record<string, string>, string]> = [
  [
    'two route files for one route',
    {
      'src/routes/posts.tsx': fileRoute('/posts'),
      'src/routes/posts/index.tsx': fileRoute('/posts/'),
      'src/routes/posts/route.tsx': fileRoute('/posts'),
    },
    'src/routes/posts/route.tsx',
  ],
  [
    'two routes with one URL',
    {
      'src/routes/index.tsx': fileRoute('/'),
      'src/routes/_auth/index.tsx': fileRoute('/_auth/'),
    },
    'src/routes/_auth/index.tsx',
  ],
]

test.for(brokenTrees)(
  'a build whose route tree cannot be generated (%s) fails, naming the files',
  async ([_, files, named], { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRouteFile(),
      ...files,
    })
    const reports: Array<unknown> = []
    const generator = new Generator({ config: configOf(root), root })
    await expect(
      createGeneratorSession({
        generator: () => generator,
        report: (error) => reports.push(error),
      }).build(),
    ).rejects.toThrow(named)
    expect(reports).toEqual([])
  },
)

test.for(brokenTrees)(
  'a dev run whose route tree cannot be generated (%s) reports it and keeps the last good tree',
  async ([_, files, named], { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRouteFile(),
    })
    const reports: Array<unknown> = []
    const { config, generator, session } = await devSession(root, (error) =>
      reports.push(error),
    )
    const entries = Object.entries(files)
    const add = async ([file, content]: [string, string]) => {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true })
      await writeFile(path.join(root, file), content)
      await session.run({ type: 'create', path: path.join(root, file) })
    }
    for (const entry of entries.slice(0, -1)) {
      await add(entry)
    }
    expect(reports).toEqual([])
    const tree = await readFile(config.generatedRouteTree, 'utf8')
    const known = routeFiles(generator)
    await add(entries.at(-1)!)
    expect(reports.map(String)).toContainEqual(expect.stringContaining(named))
    expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
    expect(routeFiles(generator)).toEqual(known)
  },
)

const rootRoute = rootRouteFile()
const postsRoute = fileRoute('/posts')

/** Calls `onWarning` while a batch reads `file` (its parse warning is logged then). */
function whileReading(file: string, onWarning: () => void): Logger {
  return {
    ...logging({ disabled: true }),
    warn: (...args) => {
      if (args.join(' ').includes(path.basename(file))) {
        onWarning()
      }
    },
  }
}

test('a cold generation with a root route file that does not parse fails naming the file', async ({
  postsRoot: root,
}) => {
  const config = configOf(root)
  await new Generator({ config, root }).run()
  const committed = await readFile(config.generatedRouteTree, 'utf8')

  await writeFile(
    path.join(root, 'src/routes/__root.tsx'),
    'export const Route = (',
  )
  await expect(new Generator({ config, root }).run()).rejects.toThrow(
    '__root.tsx',
  )
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(committed)
})

test('a root route file an edit breaks in a running generator keeps the tree and is reported', async ({
  postsRoot: root,
}) => {
  const config = configOf(root, { disableLogging: false })
  const rootFile = path.join(root, 'src/routes/__root.tsx')
  const generator = new Generator({ config, root })
  await generator.run()
  const tree = await readFile(config.generatedRouteTree, 'utf8')

  await writeFile(rootFile, 'export const Route = (')
  const { diagnostics } = await captureDiagnostics(() =>
    generator.run({ type: 'update', path: rootFile }),
  )
  expectDiagnostic(diagnostics, {
    severity: 'warning',
    file: rootFile,
    root,
    position: { line: 1 },
  })
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
})

// A root has no route to leave out: one that never parsed fails the run as a
// cold one does.
test('a new root route file that does not parse, named by a virtual route config edit in a running generator, fails the run naming it and keeps the tree', async ({
  createApp,
}) => {
  const routesConfig = (rootFile: string) =>
    `import { rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('${rootFile}', [route('/posts', 'posts.tsx')])
`
  const root = await createApp({
    'src/routes.ts': routesConfig('root.tsx'),
    'src/routes/root.tsx': rootRouteFile(),
    'src/routes/root2.tsx': 'export const Route = (',
    'src/routes/posts.tsx': postsRoute,
  })
  const config = configOf(root, { virtualRouteConfig: './src/routes.ts' })
  const generator = new Generator({ config, root })
  await generator.run()
  const tree = await readFile(config.generatedRouteTree, 'utf8')

  const routesFile = path.join(root, 'src/routes.ts')
  await writeFile(routesFile, routesConfig('root2.tsx'))
  await expect(
    generator.run({ type: 'update', path: routesFile }),
  ).rejects.toThrow('root2.tsx')
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
})

test('a build of a generator that built before fails when a route file no longer parses, naming the file', async ({
  postsRoot: root,
}) => {
  const config = configOf(root)
  const generator = new Generator({ config, root })
  const session = createGeneratorSession({ generator: () => generator })
  await session.build()
  const tree = await readFile(config.generatedRouteTree, 'utf8')

  await writeFile(
    path.join(root, 'src/routes/posts.tsx'),
    'export const Route = (',
  )
  await expect(session.build()).rejects.toThrow('posts.tsx')
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
})

test('a build after a watch run that kept the route of a broken file fails, naming the file', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  const { generator, session } = await devSession(root)
  await writeFile(posts, 'export const Route = (')
  await captureDiagnostics(() => session.run({ type: 'update', path: posts }))
  expect(routeFiles(generator)).toContain(replaceBackslash(posts))
  await expect(session.build()).rejects.toThrow('posts.tsx')
})

// A build's outcome is its drain's last batch.
test('a build fails on a route file that does not parse when another event arrives while it generates', async ({
  postsRoot: root,
}) => {
  const config = configOf(root)
  const posts = path.join(root, 'src/routes/posts.tsx')
  let later: Promise<void> | undefined
  const generator = new Generator({
    config,
    root,
    logger: whileReading(posts, () => {
      later ??= generator.run({
        type: 'update',
        path: path.join(root, 'src/routes/__root.tsx'),
      })
    }),
  })
  const session = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  })
  await session.run()
  const tree = await readFile(config.generatedRouteTree, 'utf8')
  await writeFile(posts, 'export const Route = (')
  const built = session.build()
  await expect(built).rejects.toThrow('posts.tsx')
  expect(later).toBeDefined()
  await expect(later).rejects.toThrow('posts.tsx')
  expect(await readFile(config.generatedRouteTree, 'utf8')).toBe(tree)
})

test('a build arriving during a dev batch fails on a route file that does not parse', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  let built: Promise<void> | undefined
  const generator = new Generator({
    config: configOf(root),
    root,
    logger: whileReading(posts, () => {
      built ??= session.build()
    }),
  })
  const session = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  })
  await session.run()
  await writeFile(posts, 'export const Route = (')
  const dev = session.run({ type: 'update', path: posts })
  await dev
  expect(built).toBeDefined()
  await expect(built).rejects.toThrow('posts.tsx')
})

test('a build resolves when an event arriving while it generates fixes the route file', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  let building = false
  let fixed: Promise<void> | undefined
  const generator = new Generator({
    config: configOf(root),
    root,
    logger: whileReading(posts, () => {
      if (building && !fixed) {
        writeFileSync(posts, postsRoute)
        fixed = generator.run({ type: 'update', path: posts })
      }
    }),
  })
  const session = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  })
  await session.run()
  await writeFile(posts, 'export const Route = (')
  building = true
  await session.build()
  expect(fixed).toBeDefined()
  await fixed
  expect(routeFiles(generator)).toContain(replaceBackslash(posts))
})

test('a route change a failed build read reaches the tree once the broken file is fixed', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute,
    'src/routes/posts.tsx': postsRoute,
    'src/routes/about.tsx': fileRoute('/about'),
  })
  const posts = path.join(root, 'src/routes/posts.tsx')
  const about = path.join(root, 'src/routes/about.tsx')
  const config = configOf(root)
  let armed = false
  const runs: Array<Promise<void>> = []
  config.plugins = [
    {
      name: 'edits-during-the-build',
      // Synchronous: the events join the drain of the batch that notifies.
      onRouteTreeChanged: () => {
        if (armed) {
          armed = false
          writeFileSync(about, 'export const notARoute = 1\n')
          writeFileSync(posts, 'export const Route = (')
          runs.push(
            generator.run({ type: 'update', path: about }),
            generator.run({ type: 'update', path: posts }),
          )
        }
      },
    },
  ]
  const generator = new Generator({ config, root })
  const session = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  })
  await session.run()
  armed = true
  await expect(session.build()).rejects.toThrow('posts.tsx')
  await Promise.allSettled(runs)
  await writeFile(posts, postsRoute)
  await session.run({ type: 'update', path: posts })
  expect(await readFile(config.generatedRouteTree, 'utf8')).not.toContain(
    "'/about'",
  )
})

test('a build fails on a route file known not to parse when the root route is gone too', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  const { session } = await devSession(root)
  await writeFile(posts, 'export const Route = (')
  await captureDiagnostics(() => session.run({ type: 'update', path: posts }))
  await rm(path.join(root, 'src/routes/__root.tsx'))
  await expect(session.build()).rejects.toThrow('posts.tsx')
})

test.for([
  ['fixed', (posts: string) => writeFile(posts, postsRoute)],
  ['deleted', (posts: string) => rm(posts)],
] as const)(
  'a build fails on a gone root route when the route file known not to parse was %s',
  async ([_, change], { postsRoot: root }) => {
    const posts = path.join(root, 'src/routes/posts.tsx')
    const reports: Array<unknown> = []
    const { session } = await devSession(root, (error) => reports.push(error))
    await writeFile(posts, 'export const Route = (')
    await captureDiagnostics(() => session.run({ type: 'update', path: posts }))
    await change(posts)
    await rm(path.join(root, 'src/routes/__root.tsx'))
    const built = session.build()
    await expect(built).rejects.toThrow('__root')
    await expect(built).rejects.not.toThrow('posts.tsx')
    expect(reports).toEqual([])
  },
)

test('a build names a route file known not to parse and one that never did', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  const { session } = await devSession(root)
  await writeFile(posts, 'export const Route = (')
  await captureDiagnostics(() => session.run({ type: 'update', path: posts }))
  await writeFile(
    path.join(root, 'src/routes/about.tsx'),
    'export const Route = (',
  )
  const built = session.build()
  await expect(built).rejects.toThrow('posts.tsx')
  await expect(built).rejects.toThrow('about.tsx')
})

// A symbolic link to itself is unreadable for any user.
test.for(['a-unreadable.tsx', 'z-unreadable.tsx'])(
  'a cold build fails on a route file that does not parse next to an unreadable one (%s)',
  async (unreadable, { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute,
      'src/routes/posts.tsx': 'export const Route = (',
    })
    const link = path.join(root, 'src/routes', unreadable)
    await symlink(link, link)
    const generator = new Generator({ config: configOf(root), root })
    await expect(
      createGeneratorSession({
        generator: () => generator,
        report: () => {},
      }).build(),
    ).rejects.toThrow('posts.tsx')
  },
)

test('a build fails on a route file known not to parse next to an unreadable one', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  const { session } = await devSession(root)
  await writeFile(posts, 'export const Route = (')
  await captureDiagnostics(() => session.run({ type: 'update', path: posts }))
  const link = path.join(root, 'src/routes/about.tsx')
  await symlink(link, link)
  await expect(session.build()).rejects.toThrow('posts.tsx')
})

test('a cold build names every route file that does not parse', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute,
    'src/routes/about.tsx': 'export const Route = (',
    'src/routes/posts.tsx': 'export const Route = (',
  })
  const generator = new Generator({ config: configOf(root), root })
  const built = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  }).build()
  await expect(built).rejects.toThrow('about.tsx')
  await expect(built).rejects.toThrow('posts.tsx')
})

test('a build fails on a route file an overwrite of the same size and time broke', async ({
  postsRoot: root,
}) => {
  const posts = path.join(root, 'src/routes/posts.tsx')
  const generator = new Generator({ config: configOf(root), root })
  const session = createGeneratorSession({
    generator: () => generator,
    report: () => {},
  })
  const time = new Date(1_700_000_000_000)
  await utimes(posts, time, time)
  await session.run()
  const before = await stat(posts)
  await writeFile(posts, '('.repeat(before.size))
  await utimes(posts, time, time)
  expect((await stat(posts)).mtimeMs).toBe(before.mtimeMs)
  await expect(session.build()).rejects.toThrow('posts.tsx')
})

test.for([['import { createFileRo'], ['export const = (']] as const)(
  'a cold generation and a build with a route file `%s` that names no Route fail naming the file',
  async ([content], { createApp }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute,
      'src/routes/posts.tsx': content,
    })
    const generator = () => new Generator({ config: configOf(root), root })
    await expect(generator().run()).rejects.toThrow('posts.tsx')
    const built = generator()
    await expect(
      createGeneratorSession({ generator: () => built }).build(),
    ).rejects.toThrow('posts.tsx')
  },
)

test('a Vue root route file generates', async ({ createApp }) => {
  const root = await createApp({
    'src/routes/__root.vue': `<script lang="ts">
import { createRootRoute } from '@tanstack/vue-router'
export const Route = createRootRoute()
</script>
<template><RouterView /></template>
`,
    'src/routes/posts.tsx': fileRoute('/posts', '{}', 'vue'),
  })
  const config = configOf(root, { target: 'vue' })
  await new Generator({ config, root }).run()
  expect(await readFile(config.generatedRouteTree, 'utf8')).toContain(
    '__root.vue',
  )
})

test('a virtual root route outside the routes directory that did not parse at dev start generates once fixed', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/layouts/root.tsx': 'export const Route = (',
    'src/routes/posts.tsx': postsRoute,
  })
  const config = configOf(root, {
    virtualRouteConfig: {
      type: 'root',
      file: '../layouts/root.tsx',
      children: [{ type: 'route', file: 'posts.tsx', path: '/posts' }],
    },
  })
  const generator = new Generator({ config, root })
  const reports: Array<unknown> = []
  const session = createGeneratorSession({
    generator: () => generator,
    report: (error) => reports.push(error),
  })
  await session.run()
  expect(reports.map(String)).toEqual([expect.stringContaining('root.tsx')])
  const rootFile = path.join(root, 'src/layouts/root.tsx')
  await writeFile(rootFile, rootRoute)
  await session.run({ type: 'update', path: rootFile })
  expect(await readFile(config.generatedRouteTree, 'utf8')).toContain('posts')
})
