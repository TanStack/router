/**
 * The generator entries of webpack and Rspack in `compiler.watch` (as
 * webpack-dev-server and `--watch` use it): a created route file is
 * scaffolded and joins the route tree, every compile succeeds, and closing the
 * watch session stops the generator (SPEC J1.10).
 */
import { readFile, writeFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createFileRouteCall } from '../generator-dev-app'
import { startWatchSession, until } from '../generator-watch-session'

/** How long nothing may react after the close (a build batches 50 ms). */
const quietFor = 1500

test.each(['webpack', 'rspack'] as const)(
  '%s: a created route file is scaffolded and joins the route tree the bundle runs, every compile succeeds, and closing the watch session stops the watching',
  async (bundler) => {
    const session = await startWatchSession(bundler)
    const { builds, file, run } = session

    await writeFile(file('routes/posts.js'), '')
    let ran: Awaited<ReturnType<typeof run>> | undefined
    await until(
      async () => {
        if (!builds.length || builds.at(-1)!.error) {
          return false
        }
        try {
          ran = await run('/posts')
        } catch {
          return false
        }
        return ran.routes.includes('/posts < __root__')
      },
      () =>
        `no build ran /posts (builds: ${JSON.stringify(builds)}, last run: ${JSON.stringify(ran)})`,
    )
    expect(ran!.routes).toEqual(['/posts < __root__', '__root__ < '])
    expect(ran!.html).toContain('MARK_SCAFFOLD')
    expect(
      createFileRouteCall(await readFile(file('routes/posts.js'), 'utf8')).path,
    ).toBe('/posts')
    expect(
      builds.filter((build) => build.error || build.errors.length),
    ).toEqual([])

    const tree = await readFile(file('routeTree.gen.js'), 'utf8')
    await session.close()
    await writeFile(file('routes/later.js'), '')
    await new Promise((resolve) => setTimeout(resolve, quietFor))
    expect(
      await readFile(file('routes/later.js'), 'utf8'),
      'a route file created after the watch session closed',
    ).toBe('')
    expect(
      await readFile(file('routeTree.gen.js'), 'utf8'),
      'the route tree after the watch session closed',
    ).toBe(tree)
  },
)

/** A virtual route config with `page.js` at `pagePath`, evaluated slowly. */
const slowRouteConfig = (pagePath: string) =>
  `// (a config slower to evaluate than the bundler's batch: the generator
// writes during the compilation the bundler's own event started)
await new Promise((resolve) => setTimeout(resolve, 300))
export const routes = {
  type: 'root',
  file: '__root.js',
  children: [{ type: 'route', path: '${pagePath}', file: 'page.js' }],
}
`

// The generator writes the moved route file and the tree during the
// compilation the config's edit started, which builds both from what it wrote.
test.each(['webpack', 'rspack'] as const)(
  '%s: every build serving a route the virtual route config moved serves its rewritten route file',
  async (bundler) => {
    const session = await startWatchSession(bundler, {
      files: {
        'routes.ts': slowRouteConfig('/first'),
        'routes/page.js': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/first')({ component: () => 'MARK_PAGE' })
`,
        'main.js': `export { routeTree } from './routeTree.gen.js'
export { default as pageSource } from './routes/page.js?source'
export { default as routeConfigSource } from './routes.ts?source'
`,
      },
      pluginOptions: (file) => ({ virtualRouteConfig: file('routes.ts') }),
    })
    const { builds, file, routesOf } = session
    expect(routesOf(builds.at(-1)!)).toContain('/first < __root__')

    const edited = builds.length
    await writeFile(file('routes.ts'), slowRouteConfig('/second'))
    await until(
      () =>
        builds.length > edited &&
        !!builds.at(-1)!.exports &&
        routesOf(builds.at(-1)!).includes('/second < __root__'),
      () => `no build served /second (builds: ${JSON.stringify(builds)})`,
    )
    expect(
      createFileRouteCall(await readFile(file('routes/page.js'), 'utf8')).path,
    ).toBe('/second')
    const since = builds.slice(edited)
    expect(since.filter((build) => build.error || build.errors.length)).toEqual(
      [],
    )
    expect(
      since
        .filter((build) => routesOf(build).includes('/second < __root__'))
        .map((build) => createFileRouteCall(build.exports!.pageSource).path)
        .filter((path) => path !== '/second'),
    ).toEqual([])
  },
)

/** A virtual route config with `contact.js` at `/contact`, or the root alone. */
const contactRouteConfig = (withContact: boolean) =>
  `export const routes = {
  type: 'root',
  file: '__root.js',
  children: [${withContact ? `{ type: 'route', path: '/contact', file: 'contact.js' }` : ''}],
}
`

// A watching closed and reopened on the same compiler (a tool pausing a
// compiler): a module it holds becomes a route through a config edit made
// while closed, split as configured, and a plain module again on the next edit.
test.each(['webpack', 'rspack'] as const)(
  '%s: after a watching closed, route config edits reach a module the next watching already holds',
  async (bundler) => {
    const session = await startWatchSession(bundler, {
      plugin: 'router',
      files: {
        'routes.ts': contactRouteConfig(false),
        'routes/contact.js': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/contact')({
  loader: () => 'MARK_LOADER',
  component: () => 'MARK_CONTACT',
})
`,
        'main.js': `export { routeTree } from './routeTree.gen.js'
export { Route as contact } from './routes/contact.js'
`,
      },
      pluginOptions: (file) => ({
        virtualRouteConfig: file('routes.ts'),
        autoCodeSplitting: true,
        codeSplittingOptions: { deleteNodes: ['loader'] },
      }),
    })
    const { builds, file, routesOf } = session
    const last = () => builds.at(-1)!
    const served = (from: number, routed: boolean) =>
      until(
        () =>
          builds.length > from &&
          !!last().exports &&
          routesOf(last()).includes('/contact < __root__') === routed &&
          typeof last().exports!.contact.options.loader ===
            (routed ? 'undefined' : 'function'),
        () =>
          `no build served /contact ${routed ? 'as a route without' : 'as a plain module with'} its loader (last: ${JSON.stringify(
            {
              error: last().error,
              errors: last().errors,
              routes: last().exports && routesOf(last()),
              loader: typeof last().exports?.contact.options.loader,
            },
          )})`,
      )
    expect(typeof last().exports!.contact.options.loader).toBe('function')

    const reopened = builds.length
    await session.reopen(() =>
      writeFile(file('routes.ts'), contactRouteConfig(true)),
    )
    await served(reopened, true)
    const edited = builds.length
    await writeFile(file('routes.ts'), contactRouteConfig(false))
    await served(edited, false)
    expect(
      builds
        .slice(reopened)
        .filter((build) => build.error || build.errors.length),
    ).toEqual([])
  },
)
