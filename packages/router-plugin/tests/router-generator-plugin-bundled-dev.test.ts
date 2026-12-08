import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { expect, it } from 'vitest'

const timeout = 60_000

const routeSource = (routePath: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${routePath}')({})
`

it(
  'a route file created in bundled dev joins the route tree and the bundle',
  async () => {
    // Keep the app inside the package so runtime imports resolve.
    const root = await mkdtemp(path.join(__dirname, '.bundled-dev-'))
    await mkdir(path.join(root, 'routes'))
    const files: Record<string, string> = {
      'index.html': '<script type="module" src="/main.ts"></script>',
      'main.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const router = createRouter({ routeTree })
`,
      'routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({})
`,
      'routes/index.tsx': routeSource('/'),
    }
    for (const [file, code] of Object.entries(files)) {
      await writeFile(path.join(root, file), code)
    }
    const { tanstackRouter } = await import('../src/vite')
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { port: 0, strictPort: false },
      experimental: { bundledDev: true },
      plugins: [
        tanstackRouter({
          target: 'react',
          routesDirectory: './routes',
          generatedRouteTree: './routeTree.gen.ts',
          disableLogging: true,
        }),
      ],
    })
    try {
      await server.listen()
      const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, '')
      const fetchText = async (url: string) => (await fetch(url)).text()
      /** The JS that the page loads, as Vite serves it now. */
      const servedScripts = async () => {
        const html = await fetchText(`${origin}/`)
        const sources = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(
          (match) => match[1]!,
        )
        const scripts = await Promise.all(
          sources.map((source) => fetchText(new URL(source, origin).href)),
        )
        return scripts.join('\n')
      }
      // Until the first build is done, Vite serves a fallback page instead.
      await expect
        .poll(servedScripts, { timeout: 10_000 })
        .toContain('IndexRoute')
      expect(await servedScripts()).not.toContain('/contact')

      await writeFile(
        path.join(root, 'routes/contact.tsx'),
        routeSource('/contact'),
      )

      await expect
        .poll(() => readFile(path.join(root, 'routeTree.gen.ts'), 'utf8'), {
          timeout: 10_000,
        })
        .toContain(`'/contact'`)
      await expect
        .poll(servedScripts, { timeout: 10_000 })
        .toContain('/contact')
    } finally {
      await server.close()
      await rm(root, { recursive: true, force: true })
    }
  },
  timeout,
)
