/**
 * A route file whose server fn the loader and the split component both read
 * (SPEC G11, J4.1, J4.12, J2.3, J2.4): built with Vite and Rsbuild and served
 * like a deployed app, and on a Vite dev server, the compiler, the code
 * splitter and import protection compose on one module.
 */
import react from '@vitejs/plugin-react'
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import {
  buildStartShared,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { startDevServer, startServerEntryFiles } from '../dev-server'
import {
  reportedViolations,
  violationRecorder,
} from '../importProtection/start-apps'
import {
  openAppPage,
  pageEntries,
  rootDocument,
  routerFile,
  serveStartBuildShared,
  startPageEntries,
} from './start-compose-app'
import type { AppPage, serveStartBuild } from './start-compose-app'
import type { StartBuild } from '../build-harness'

const files = {
  'src/db.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
  'src/routes/__root.tsx': rootDocument(['/', '/posts']),
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_HOME</p> })
`,
  'src/routes/posts.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useState } from 'react'
import { secret } from '../db.server'

// Module state the loader fills and the component reads: one instance.
const cache = new Map<string, string>()
// Top-level code of the route module: runs once per environment.
;(globalThis as any).__postsInits = ((globalThis as any).__postsInits ?? 0) + 1

const getPosts = createServerFn().handler(async () => 'posts:' + secret())

function Posts() {
  const data = Route.useLoaderData()
  const [clicked, setClicked] = useState('')
  return (
    <div>
      <p data-testid="data">{'MARK_POSTS_COMPONENT ' + data}</p>
      <button
        data-testid="load"
        onClick={async () => {
          setClicked((await getPosts()) + '|' + (cache.get('posts') ?? 'MARK_NO_CACHE'))
        }}
      >
        load
      </button>
      <p data-testid="clicked">{clicked}</p>
    </div>
  )
}

export const Route = createFileRoute('/posts')({
  loader: async () => {
    const posts = await getPosts()
    cache.set('posts', posts)
    return posts
  },
  component: Posts,
})
`,
  'src/router.ts': routerFile,
  ...pageEntries,
}

async function visitPosts(page: AppPage) {
  const scriptsBefore = page.scriptRequests.length
  await page.follow('posts')
  await page.waitForText('MARK_POSTS_COMPONENT posts:MARK_SECRET', {
    selector: '[data-testid=data]',
  })
  const scriptsLoadedForPosts = page.scriptRequests.slice(scriptsBefore)
  await page.page.locator('[data-testid=load]').click()
  await page.waitForText(/posts:MARK_SECRET\|/, {
    selector: '[data-testid=clicked]',
  })
  return {
    clicked: await page.text('[data-testid=clicked]'),
    inits: await page.page.evaluate<number>('globalThis.__postsInits'),
    requests: [...page.serverFnRequests],
    scriptsLoadedForPosts,
    errors: [...page.errors],
  }
}

const visited = {
  clicked: 'posts:MARK_SECRET|posts:MARK_SECRET',
  inits: 1,
  requests: [expect.stringMatching(/^\/_serverFn\/./), expect.any(String)],
  errors: [],
}

describe.each(startBundlers)('%s production build, served', (bundler) => {
  let build: StartBuild
  let served: Awaited<ReturnType<typeof serveStartBuild>>

  const building = closeAfterAll()
  const serving = closeAfterAll()
  beforeAll(async () => {
    build = await building(() =>
      buildStartShared({
        bundler,
        files: { ...startPageEntries, ...files },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      }),
    )
    served = await serving(() => serveStartBuildShared(build))
  }, 60_000)

  test('nothing of the server-only module is in the client build, and import protection reports nothing', () => {
    expect({
      secret: build.client.where('MARK_SECRET'),
      serverModule: build.client.chunks
        .filter((chunk) => chunk.code.includes('db.server'))
        .map((chunk) => chunk.fileName),
      violations: reportedViolations(build),
    }).toEqual({ secret: 'nowhere', serverModule: [], violations: [] })
  })

  test('the component is in a chunk of its own', () => {
    expect(build.client.where('MARK_POSTS_COMPONENT')).toBe('lazy')
  })

  test('the server renders the loader data through the server fn', async () => {
    const { result } = await build.ssr.run(
      `return await entry.renderPath(entry.getRouter().routeTree, '/posts')`,
    )
    expect(result).toContain('MARK_POSTS_COMPONENT posts:MARK_SECRET')
  })

  // Same bug as start-build-server-fn-cases.test.ts "SSR: a server fn module is
  // initialised once and shares its state with SSR code".
  test('the server runs the route module once', async () => {
    const { result } = await build.ssr.run(
      `await entry.renderPath(entry.getRouter().routeTree, '/posts')
return globalThis.__postsInits`,
    )
    expect(result).toBe(1)
  })

  test('the page navigates to the route, loads its chunk, and the loader and a click call the same server fn the server answers', async () => {
    const page = await openAppPage(served, '/')
    await page.waitForText('MARK_HOME', { selector: '#app' })
    const result = await visitPosts(page)
    const chunks = build.client.locate('MARK_POSTS_COMPONENT').lazy
    expect(result).toEqual({
      ...visited,
      scriptsLoadedForPosts: expect.arrayContaining(
        chunks.map((chunk) => `/${chunk}`),
      ),
    })
    expect(result.requests[1]).toBe(result.requests[0])
    const id = result.requests[0]!.slice('/_serverFn/'.length)
    expect(
      (
        await build.ssr.run(
          `${callByIdPrelude}return await callById(${JSON.stringify(id)})`,
        )
      ).result,
    ).toBe('posts:MARK_SECRET')
  })
})

describe('Vite dev server with Start', () => {
  test('the page navigates to the route, and the loader and a click call the same server fn the dev server answers', async () => {
    const recorder = violationRecorder()
    const server = await startDevServer({
      start: { importProtection: recorder.importProtection },
      browser: true,
      config: {
        optimizeDeps: {
          include: [
            'react',
            'react/jsx-dev-runtime',
            'react-dom',
            'react-dom/client',
            '@tanstack/react-router',
            '@tanstack/react-router > @tanstack/router-core > seroval',
            '@tanstack/react-router > @tanstack/router-core > seroval-plugins/web',
          ],
        },
      },
      plugins: [react()],
      files: {
        ...startServerEntryFiles,
        'harness/client-entry.ts': startPageEntries['harness/client-entry.ts'],
        ...files,
      },
    })
    const page = await openAppPage({ url: server.url! }, '/')
    await page.waitForText('MARK_HOME', { selector: '#app' })
    const result = await visitPosts(page)
    expect(result).toEqual({
      ...visited,
      scriptsLoadedForPosts: expect.any(Array),
    })
    const served = await Promise.all(
      result.scriptsLoadedForPosts.map(
        async (url) => (await server.fetch(url)).body,
      ),
    )
    expect(served.some((code) => code.includes('MARK_POSTS_COMPONENT'))).toBe(
      true,
    )
    expect(result.requests[1]).toBe(result.requests[0])
    expect(reportedViolations({ root: server.root, ...recorder })).toEqual([])
  })
})
