/**
 * A watch session (`createGeneratorSession().watch()`, as Rspack, webpack and
 * the CLI run it) under file operations: the route tree on disk, loaded by the
 * real router, and the routes the session hands over.
 */
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import {
  chmod,
  mkdir,
  open,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { expect, onTestFinished, vi } from 'vitest'
import {
  physical,
  rootRoute as virtualRootRoute,
  route as virtualRoute,
} from '@tanstack/virtual-file-routes'
import { Generator, createGeneratorSession, replaceBackslash } from '../src'
import { configOf, fileRoute, rootRoute, save, saveByRename } from './app'
import { test } from './test'
import type { Config, GetRoutesByFileMapResult } from '../src'

/** A watch session on the app at `root`, once it watches and ran. */
async function watchApp(
  root: string,
  config: Config,
  generator = new Generator({ config, root }),
) {
  const reported: Array<string> = []
  let routes: GetRoutesByFileMapResult = new Map()
  const session = createGeneratorSession({
    generator: () => generator,
    publish: (routesByFile) => {
      routes = routesByFile
    },
    report: (error) => reported.push(String(error)),
  })
  onTestFinished(() => session.close())
  await session.watch()
  return {
    reported,
    routeFiles: () =>
      [...routes.keys()].map((file) =>
        path.relative(root, file).split(path.sep).join('/'),
      ),
  }
}

/** Waits until `holds()`, with nothing in `problems()` meanwhile. */
const until = (
  holds: () => boolean | Promise<boolean>,
  problems: () => Array<string> = () => [],
) =>
  expect
    .poll(async () => ({ holds: await holds(), problems: problems() }), {
      timeout: 10_000,
    })
    .toEqual({ holds: true, problems: [] })

const app = {
  'src/routes/__root.tsx': rootRoute(),
  'src/routes/index.tsx': fileRoute('/'),
  'src/routes/a.tsx': fileRoute('/a'),
}
const appRoutes = {
  __root__: 'routes/__root.tsx',
  '/': 'routes/index.tsx',
  '/a': 'routes/a.tsx',
}

// A git operation (`git stash push -u` of a new route, `reset --hard`): the
// route tree event comes ~100 ms before the delete's.
test('a route tree written as a route file is deleted is never replaced by one that imports the deleted file', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  await new Generator({ config, root }).run()
  const committed = await readFile(config.generatedRouteTree, 'utf8')
  const extra = await save(root, 'src/routes/extra.tsx', fileRoute('/extra'))
  const published = new Set<string>()
  let recording = false
  const session = await watchApp(
    root,
    config,
    new Generator({
      config,
      root,
      onWrite: ({ destination }) => {
        if (recording && destination === config.generatedRouteTree) {
          published.add(readFileSync(destination, 'utf8'))
        }
      },
    }),
  )
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    ...appRoutes,
    '/extra': 'routes/extra.tsx',
  })

  recording = true
  writeFileSync(config.generatedRouteTree, committed)
  rmSync(extra)

  await until(
    async () =>
      !session.routeFiles().includes('src/routes/extra.tsx') &&
      (await readFile(config.generatedRouteTree, 'utf8')) === committed,
    () => session.reported,
  )

  const observed = path.join(path.dirname(config.generatedRouteTree), 'seen')
  let index = 0
  for (const content of published) {
    const file = `${observed}-${index++}.gen.ts`
    await writeFile(file, content)
    expect(await routesOf(file)).toEqual(appRoutes)
  }
  expect(await routesOf(config.generatedRouteTree)).toEqual(appRoutes)
})

test('after the temporary directory is deleted, an added route reaches the route tree', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  const session = await watchApp(root, config)
  await save(root, 'src/routes/b.tsx', fileRoute('/b'))
  await until(
    () => session.routeFiles().includes('src/routes/b.tsx'),
    () => session.reported,
  )

  expect(replaceBackslash(config.tmpDir)).toBe(
    replaceBackslash(path.join(root, '.tanstack/tmp')),
  )
  await rm(path.join(root, '.tanstack'), { recursive: true, force: true })
  await save(root, 'src/routes/c.tsx', fileRoute('/c'))

  await until(
    () => session.routeFiles().includes('src/routes/c.tsx'),
    () => session.reported,
  )
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    ...appRoutes,
    '/b': 'routes/b.tsx',
    '/c': 'routes/c.tsx',
  })
})

test('an edit of a route file the virtual route config names outside the routes directory is handled', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/external/item.tsx': fileRoute('/item'),
  })
  const config = configOf(root, {
    virtualRouteConfig: virtualRootRoute('__root.tsx', [
      virtualRoute('/item', '../external/item.tsx'),
    ]),
  })
  const session = await watchApp(root, config)
  const item = await save(root, 'src/external/item.tsx', fileRoute('/wrong'))
  await until(
    async () => (await readFile(item, 'utf8')).includes(`'/item'`),
    () => session.reported,
  )
})

/** Saves a file in place, never empty in between (an empty route file is scaffolded). */
async function saveInPlace(file: string, content: string) {
  const handle = await open(file, 'r+')
  try {
    await handle.write(content, 0)
    await handle.truncate(Buffer.byteLength(content))
  } finally {
    await handle.close()
  }
}

// chokidar 5 dropped a change within 50 ms of the previous one (fixed in 6).
test('a save of a route file right after the generator handled the previous one is handled', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp({
    ...app,
    'src/routes/b.tsx': 'export {}\n',
  })
  const config = configOf(root)
  const generator = new Generator({ config, root })
  const b = path.join(root, 'src/routes/b.tsx')
  // The second save, as soon as the run of the first one's event ended
  const run = generator.run.bind(generator)
  const saveFailures: Array<string> = []
  let secondSave: Promise<void> | undefined
  vi.spyOn(generator, 'run').mockImplementation((event) => {
    const started = run(event)
    if (
      !secondSave &&
      event &&
      'path' in event &&
      path.basename(event.path) === 'b.tsx'
    ) {
      secondSave = started
        .then(() => saveInPlace(b, fileRoute('/b')))
        .catch((error: unknown) => {
          saveFailures.push(String(error))
        })
    }
    return started
  })
  const session = await watchApp(root, config, generator)

  await saveInPlace(b, 'export const draft = true\n')

  await until(
    () => session.routeFiles().includes('src/routes/b.tsx'),
    () => [...session.reported, ...saveFailures],
  )
  await secondSave
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    ...appRoutes,
    '/b': 'routes/b.tsx',
  })
})

// chokidar 5 stopped watching a deleted directory it was given (fixed in 6).
test('after the routes directory is deleted and created again, its routes reach the route tree', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  await new Generator({ config, root }).run()
  const session = await watchApp(root, config)

  await rm(path.join(root, 'src/routes'), {
    recursive: true,
    force: true,
    maxRetries: 5,
  })
  await until(() => session.reported.length > 0)

  for (const [file, content] of Object.entries(app)) {
    await save(root, file, content)
  }
  await save(root, 'src/routes/b.tsx', fileRoute('/b'))

  // runs of the deletion's events may still fail meanwhile
  await until(() => session.routeFiles().includes('src/routes/b.tsx'))
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    ...appRoutes,
    '/b': 'routes/b.tsx',
  })
})

// Nothing is added to the closed watcher (chokidar 6 throws then).
test('a session closed while a run that adds a physical() mount is in flight lets the run end', async ({
  createApp,
  routesOf,
}) => {
  const routeConfig = (mounts: string) =>
    `import { physical, rootRoute, route } from '@tanstack/virtual-file-routes'

export const routes = rootRoute('__root.tsx', [route('/a', 'a.tsx')${mounts}])
`
  const root = await createApp({
    'routes.ts': routeConfig(''),
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/a.tsx': fileRoute('/a'),
    'src/legacy/b.tsx': fileRoute('/legacy/b'),
  })
  const config = configOf(root, { virtualRouteConfig: './routes.ts' })
  const generator = new Generator({ config, root })
  let routes: GetRoutesByFileMapResult = new Map()
  const session = createGeneratorSession({
    generator: () => generator,
    publish: (routesByFile) => {
      routes = routesByFile
    },
  })
  onTestFinished(() => session.close())
  await session.watch()
  const routeFiles = () =>
    [...routes.keys()].map((file) =>
      path.relative(root, file).split(path.sep).join('/'),
    )

  // The runs from the config edit's event on end once the session is closed
  const run = generator.run.bind(generator)
  let release = () => {}
  const closed = new Promise<void>((resolve) => {
    release = resolve
  })
  let observed = (_run: { run: Promise<void> }) => {}
  const configRun = new Promise<{ run: Promise<void> }>((resolve) => {
    observed = resolve
  })
  let holding = false
  vi.spyOn(generator, 'run').mockImplementation((event) => {
    const started = run(event)
    const configEvent =
      event !== undefined &&
      'path' in event &&
      path.basename(event.path) === 'routes.ts'
    if (!holding && !configEvent) {
      return started
    }
    const held = Promise.all([started, closed]).then(() => undefined)
    if (!holding) {
      holding = true
      observed({ run: held })
    }
    return held
  })
  // (runs of events FSEvents reports from before the watch read `routes.ts`
  // while it is saved)
  await saveByRename(
    root,
    'routes.ts',
    routeConfig(`, physical('/legacy', '../legacy')`),
  )
  const inFlight = (await configRun).run
  await session.close()
  release()

  await inFlight
  await until(() => routeFiles().includes('src/legacy/b.tsx'))
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    __root__: 'routes/__root.tsx',
    '/a': 'routes/a.tsx',
    '/legacy/b': 'legacy/b.tsx',
  })
})

// A link into a directory that can be searched but not read, which chokidar 6
// cannot watch (root reads every directory).
test.runIf(process.platform === 'linux' && process.getuid?.() !== 0)(
  'a path the watcher cannot watch is reported, and the session keeps watching the others',
  async ({ createApp, routesOf }) => {
    const root = await createApp({
      ...app,
      'outside/b.tsx': fileRoute('/b'),
    })
    const config = configOf(root)
    const outside = path.join(root, 'outside')
    await symlink(
      path.join(outside, 'b.tsx'),
      path.join(root, 'src/routes/b.tsx'),
    )
    onTestFinished(() => chmod(outside, 0o755))
    await chmod(outside, 0o111)
    const session = await watchApp(root, config)
    expect(session.reported).not.toEqual([])

    await save(root, 'src/routes/c.tsx', fileRoute('/c'))
    await until(() => session.routeFiles().includes('src/routes/c.tsx'))
    expect(await routesOf(config.generatedRouteTree)).toEqual({
      ...appRoutes,
      '/b': '../outside/b.tsx',
      '/c': 'routes/c.tsx',
    })
  },
)

test('a session closed before its watcher is ready ends its watch() without a run, and watches again on the next', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  const generator = new Generator({ config, root })
  let published = 0
  let routes: GetRoutesByFileMapResult = new Map()
  const session = createGeneratorSession({
    generator: () => generator,
    publish: (routesByFile) => {
      published++
      routes = routesByFile
    },
  })
  const handedOver = (file: string) =>
    routes.has(replaceBackslash(path.join(root, file)))
  onTestFinished(() => session.close())
  const watching = session.watch()
  await session.close()
  const ended = await Promise.race([
    watching.then(() => 'ended'),
    new Promise((resolve) => setTimeout(() => resolve('pending'), 5_000)),
  ])
  expect(ended).toBe('ended')
  expect(published).toBe(0)

  // by what it hands over, not how often: FSEvents may report earlier writes
  await session.watch()
  expect(handedOver('src/routes/a.tsx')).toBe(true)
  expect(await routesOf(config.generatedRouteTree)).toEqual(appRoutes)
  await save(root, 'src/routes/b.tsx', fileRoute('/b'))
  await until(() => handedOver('src/routes/b.tsx'))
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    ...appRoutes,
    '/b': 'routes/b.tsx',
  })
  await session.close()
})

// The host's getter reads `this`: the session calls it on the options object.
test('after the host replaces the generator, the watcher hands each event to the current one', async ({
  createApp,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  const reported: Array<string> = []
  let routes: GetRoutesByFileMapResult = new Map()
  const host = {
    current: new Generator({ config, root }),
    generator() {
      return this.current
    },
    publish: (routesByFile: GetRoutesByFileMapResult) => {
      routes = routesByFile
    },
    report: (error: unknown) => reported.push(String(error)),
  }
  const session = createGeneratorSession(host)
  onTestFinished(() => session.close())
  await session.watch()
  host.current.retire()
  host.current = new Generator({ config, root })
  const generator = host.current
  await session.run()

  const created = await save(root, 'src/routes/new.tsx', fileRoute('/new'))
  await until(
    () => routes.has(replaceBackslash(created)),
    () => reported,
  )
  expect(generator.getRoutesByFileMap().has(replaceBackslash(created))).toBe(
    true,
  )
})

test('a generator that replaces a failed one is handed over without its failure', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/a.tsx': 'export const Route = createFileRoute(\n',
  })
  const config = configOf(root)
  let generator = new Generator({ config, root })
  const failures: Array<unknown> = []
  const session = createGeneratorSession({
    generator: () => generator,
    publish: (_, failure) => failures.push(failure),
    report: () => {},
  })
  await session.run()
  expect(failures).toEqual([expect.any(Error)])

  const a = await save(root, 'src/routes/a.tsx', fileRoute('/a'))
  const settling = session.run({ type: 'update', path: a })
  generator.retire()
  generator = new Generator({ config, root })
  await settling
  expect(failures.at(-1)).toBeUndefined()
})

// The host replaces the generator while its route tree's temporary file
// exists, before its rename.
test('a generator replaced while it writes the route tree has written it before its successor runs', async ({
  createApp,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  await mkdir(config.tmpDir, { recursive: true })
  const order: Array<string> = []
  const host = {
    current: new Generator({
      config,
      root,
      onWrite: () => order.push('replaced generator wrote'),
    }),
    generator() {
      return this.current
    },
  }
  const successor = new Generator({ config, root })
  const run = successor.run.bind(successor)
  vi.spyOn(successor, 'run').mockImplementation((event) => {
    order.push('successor runs')
    return run(event)
  })
  const session = createGeneratorSession(host)
  let replaced: Promise<void> | undefined
  let running = true
  // (each file operation of the write completes in a turn of the event loop
  // of its own: a check in every turn sees the temporary file)
  const replaceOnceWriting = () => {
    if (!running) {
      return
    }
    if (readdirSync(config.tmpDir).length === 0) {
      setImmediate(replaceOnceWriting)
      return
    }
    host.current.retire()
    host.current = successor
    replaced = session.run()
  }
  setImmediate(replaceOnceWriting)
  await session.run()
  running = false
  expect(replaced).toBeDefined()
  await replaced
  expect(order).toEqual(['replaced generator wrote', 'successor runs'])
})

// The config file saved twice in a row while the first generator's route
// tree's temporary file exists, before its rename.
test('a generator replaced twice while it writes the route tree has written it before the last one runs', async ({
  createApp,
}) => {
  const root = await createApp(app)
  const config = configOf(root)
  await mkdir(config.tmpDir, { recursive: true })
  const order: Array<string> = []
  const host = {
    current: new Generator({
      config,
      root,
      onWrite: () => order.push('first generator wrote'),
    }),
    generator() {
      return this.current
    },
  }
  const second = new Generator({ config, root })
  const last = new Generator({ config, root })
  const run = last.run.bind(last)
  vi.spyOn(last, 'run').mockImplementation((event) => {
    order.push('last runs')
    return run(event)
  })
  const session = createGeneratorSession(host)
  let replaced: Promise<unknown> | undefined
  let running = true
  // (each file operation of the write completes in a turn of the event loop
  // of its own: a check in every turn sees the temporary file)
  const replaceOnceWriting = () => {
    if (!running) {
      return
    }
    if (readdirSync(config.tmpDir).length === 0) {
      setImmediate(replaceOnceWriting)
      return
    }
    host.current.retire()
    host.current = second
    const secondRun = session.run()
    host.current.retire()
    host.current = last
    replaced = Promise.all([secondRun, session.run()])
  }
  setImmediate(replaceOnceWriting)
  await session.run()
  running = false
  expect(replaced).toBeDefined()
  await replaced
  expect(order).toEqual(['first generator wrote', 'last runs'])
})

/** An app whose batches fail (two route files for `/a`), its generator run once. */
const failingApp = {
  ...app,
  'src/routes/(g)/a.tsx': fileRoute('/a'),
}
const failingAppFiles = (root: string) =>
  ['index.tsx', 'a.tsx', '(g)/a.tsx'].map((file) =>
    path.join(root, 'src/routes', file),
  )

test('a failed batch of several events is reported and handed over once', async ({
  createApp,
}) => {
  const root = await createApp(failingApp)
  const config = configOf(root)
  let generator = new Generator({ config, root })
  const reported: Array<unknown> = []
  let published = 0
  const session = createGeneratorSession({
    generator: () => generator,
    publish: () => published++,
    report: (error) => reported.push(error),
  })
  await session.run()
  reported.length = 0
  published = 0

  const files = failingAppFiles(root)
  await Promise.all(
    files.map((file) => session.run({ type: 'update', path: file })),
  )
  expect(reported).toHaveLength(1)
  expect(published).toBe(1)

  // the same events while a replaced generator hands over
  reported.length = 0
  published = 0
  generator = new Generator({ config, root })
  await Promise.all(
    files.map((file) => session.run({ type: 'update', path: file })),
  )
  expect(reported).toHaveLength(1)
  expect(published).toBe(1)
})

// One save: the generator's watcher reports it, and the bundler's watch
// compilation hands it over too.
test('a failed batch the watcher and a watch compilation both hand a save to is reported once', async ({
  createApp,
}) => {
  const root = await createApp(failingApp)
  const config = configOf(root)
  const generator = new Generator({ config, root })
  const reported: Array<unknown> = []
  const session = createGeneratorSession({
    generator: () => generator,
    report: (error) => reported.push(error),
  })
  onTestFinished(() => session.close())
  await session.watchRun([], [])
  reported.length = 0

  const [file] = failingAppFiles(root)
  await Promise.all([
    session.run({ type: 'update', path: file! }),
    session.watchRun([file!], []),
  ])
  expect(reported).toHaveLength(1)
})

const outsideMount = (root: string) =>
  configOf(root, {
    virtualRouteConfig: virtualRootRoute('__root.tsx', [
      virtualRoute('/a', 'a.tsx'),
      physical('/shared', '../outside'),
    ]),
  })

test('a physical() mount created after the watch started joins the routes', async ({
  createApp,
}) => {
  const root = await createApp(app)
  const session = await watchApp(root, outsideMount(root))
  expect(session.reported).not.toEqual([])

  await save(root, 'src/outside/b.tsx', fileRoute('/shared/b'))
  await until(() => session.routeFiles().includes('src/outside/b.tsx'))
})

// Created when the first generation, which found the mount, is published.
test('a route file created in a physical() mount while the watch adds the mount joins the routes', async ({
  createApp,
}) => {
  const root = await createApp({
    ...app,
    'src/outside/a.tsx': fileRoute('/shared/a'),
  })
  const config = outsideMount(root)
  let created = false
  const generator = new Generator({
    config: {
      ...config,
      plugins: [
        {
          name: 'creates a route file',
          onRouteTreeChanged: () => {
            if (!created) {
              created = true
              writeFileSync(
                path.join(root, 'src/outside/b.tsx'),
                fileRoute('/shared/b'),
              )
            }
          },
        },
      ],
    },
    root,
  })
  const session = await watchApp(root, config, generator)

  await until(
    () => session.routeFiles().includes('src/outside/b.tsx'),
    () => session.reported,
  )
})

// chokidar keeps an unwatched path ignored until that exact path is added
// again (chokidar 6 README, `.unwatch`): a mount that moves away from a
// directory and back to its parent still sees the files under it.
test('a physical() mount moved away from a directory and back to its parent sees the files created under that directory', async ({
  createApp,
}) => {
  const routeConfig = (mount: string) =>
    `import { physical, rootRoute, route } from '@tanstack/virtual-file-routes'

export const routes = rootRoute('__root.tsx', [route('/a', 'a.tsx'), physical('/shared', '${mount}')])
`
  const root = await createApp({
    'routes.ts': routeConfig('../outside/child'),
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/a.tsx': fileRoute('/a'),
    'src/outside/child/c.tsx': fileRoute('/shared/c'),
    'src/outside/top.tsx': fileRoute('/shared/top'),
    'src/elsewhere/e.tsx': fileRoute('/shared/e'),
  })
  const config = configOf(root, { virtualRouteConfig: './routes.ts' })
  const session = await watchApp(root, config)
  await until(() => session.routeFiles().includes('src/outside/child/c.tsx'))

  // The runs of the files the mount reports as created read `routes.ts`
  // while it is saved.
  await saveByRename(root, 'routes.ts', routeConfig('../elsewhere'))
  await until(() => session.routeFiles().includes('src/elsewhere/e.tsx'))
  await saveByRename(root, 'routes.ts', routeConfig('../outside'))
  await until(() => session.routeFiles().includes('src/outside/top.tsx'))

  await save(root, 'src/outside/child/new.tsx', fileRoute('/shared/child/new'))
  await until(
    () => session.routeFiles().includes('src/outside/child/new.tsx'),
    () => session.reported,
  )
})
