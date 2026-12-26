import dns from 'node:dns'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prerenderWithVite } from '../src/vite/prerender'
import type { RequestListener, Server } from 'node:http'
import type { AddressInfo } from 'node:net'

const preview = vi.hoisted(() => vi.fn())

vi.mock('../src/utils', async () => {
  const actual = await vi.importActual<any>('../src/utils')
  return {
    ...actual,
    createLogger: () => ({ info: () => {}, warn: () => {}, error: () => {} }),
  }
})
vi.mock('vite', () => ({ preview }))

const originalPrerendering = process.env.TSS_PRERENDERING
const originalClientOutputDir = process.env.TSS_CLIENT_OUTPUT_DIR

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name]
  } else {
    process.env[name] = value
  }
}

function makeStartConfig() {
  return {
    prerender: {
      enabled: true,
      autoStaticPathsDiscovery: false,
      concurrency: 1,
      failOnError: false,
    },
    pages: [{ path: '/about' }],
    router: { basepath: '' },
    spa: {
      enabled: false,
      prerender: {
        outputPath: '/_shell',
        crawlLinks: false,
        retryCount: 0,
        enabled: true,
      },
    },
  } as any
}

describe('Vite prerender network sink', () => {
  beforeEach(() => {
    preview.mockReset().mockResolvedValue({
      resolvedUrls: { local: ['http://127.0.0.1:4173/'] },
      close: vi.fn(),
    })
  })

  afterEach(() => {
    restoreEnv('TSS_PRERENDERING', originalPrerendering)
    restoreEnv('TSS_CLIENT_OUTPUT_DIR', originalClientOutputDir)
    vi.unstubAllGlobals()
  })

  it('does not fetch a raw redirect outside the preview origin', async () => {
    const fetch = vi.fn(
      async (_input: string | URL | Request, _init?: RequestInit) =>
        new Response(null, {
          status: 307,
          headers: { location: 'https://attacker.test/leak' },
        }),
    )
    vi.stubGlobal('fetch', fetch)
    const builder = {
      environments: {
        ssr: { config: { configFile: '/vite.config.ts' } },
        client: { config: { build: { outDir: '/client' } } },
      },
    } as any

    await prerenderWithVite({ startConfig: makeStartConfig(), builder })

    expect(fetch).toHaveBeenCalledOnce()
    const request = fetch.mock.calls[0]![0]
    expect(request).toBeInstanceOf(Request)
    if (!(request instanceof Request)) {
      throw new Error('Expected the Vite prerender sink to fetch a Request')
    }
    expect(request.url).toBe('http://127.0.0.1:4173/about/')
    expect(request.redirect).toBe('manual')
  })

  it('follows an absolute redirect on the actual Vite preview origin', async () => {
    const fetch = vi.fn(
      async (_input: string | URL | Request) =>
        new Response(null, { status: 404 }),
    )
    fetch.mockResolvedValueOnce(
      new Response(null, {
        status: 307,
        headers: { location: 'http://127.0.0.1:4173/next/?from=about' },
      }),
    )
    vi.stubGlobal('fetch', fetch)
    const builder = {
      environments: {
        ssr: { config: { configFile: '/vite.config.ts' } },
        client: { config: { build: { outDir: '/client' } } },
      },
    } as any

    await prerenderWithVite({ startConfig: makeStartConfig(), builder })

    expect(fetch).toHaveBeenCalledTimes(2)
    const requests = fetch.mock.calls.map(([request]) => {
      expect(request).toBeInstanceOf(Request)
      if (!(request instanceof Request)) {
        throw new Error('Expected the Vite prerender sink to fetch a Request')
      }
      expect(request.redirect).toBe('manual')
      return request.url
    })
    expect(requests).toEqual([
      'http://127.0.0.1:4173/about/',
      'http://127.0.0.1:4173/next/?from=about',
    ])
  })
})

const hasIPv6Loopback = Object.values(networkInterfaces()).some((addresses) =>
  addresses?.some(({ address }) => address === '::1'),
)

describe.skipIf(!hasIPv6Loopback)('Vite prerender on localhost', () => {
  const servers: Array<Server> = []
  let outDir: string

  async function listen(host: string, port: number, listener: RequestListener) {
    const server = createServer(listener).listen(port, host)
    servers.push(server)
    await once(server, 'listening')
    return server
  }

  async function startPreview(host: string) {
    const requestedHosts: Array<string | undefined> = []
    const middlewares: RequestListener = (req, res) => {
      requestedHosts.push(req.headers.host)
      res.setHeader('content-type', 'text/html')
      res.end('<h1>About</h1>')
    }
    const httpServer = await listen(host, 0, middlewares)
    const { port } = httpServer.address() as AddressInfo
    const close = vi.fn()
    preview.mockReset().mockResolvedValue({
      httpServer,
      middlewares,
      resolvedUrls: { local: [`http://localhost:${port}/`], network: [] },
      close,
    })
    return { port, requestedHosts, close }
  }

  function resolveLocalhostTo(address: string) {
    const lookup = dns.lookup as (...args: Array<unknown>) => void
    vi.spyOn(dns, 'lookup').mockImplementation(((
      hostname: string,
      ...rest: Array<unknown>
    ) =>
      lookup(
        hostname === 'localhost' ? address : hostname,
        ...rest,
      )) as typeof dns.lookup)
  }

  async function prerenderPage(path: string) {
    const startConfig = makeStartConfig()
    startConfig.pages = [{ path }]
    startConfig.prerender.failOnError = true
    await prerenderWithVite({
      startConfig,
      builder: {
        environments: {
          ssr: { config: { configFile: '/vite.config.ts' } },
          client: { config: { build: { outDir } } },
        },
      } as any,
    })
    return readFile(join(outDir, path, 'index.html'), 'utf8')
  }

  beforeEach(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'prerender-vite-'))
  })

  afterEach(async () => {
    restoreEnv('TSS_PRERENDERING', originalPrerendering)
    restoreEnv('TSS_CLIENT_OUTPUT_DIR', originalClientOutputDir)
    vi.restoreAllMocks()
    for (const server of servers.splice(0)) {
      server.close()
      server.closeAllConnections()
    }
    await rm(outDir, { recursive: true, force: true })
  })

  // Vite listens on one of the two addresses. In a container without IPv6, or when a busy
  // process makes Node give up on the first address, requests go to the other one.
  it.each([
    { listensOn: '::1', connectsTo: '127.0.0.1' },
    { listensOn: '127.0.0.1', connectsTo: '::1' },
  ])(
    'reaches a preview server on $listensOn through $connectsTo',
    async ({ listensOn, connectsTo }) => {
      const { port, requestedHosts } = await startPreview(listensOn)
      resolveLocalhostTo(connectsTo)

      expect(await prerenderPage('/about')).toBe('<h1>About</h1>')

      expect(requestedHosts).toEqual([`localhost:${port}`])
      await expect(fetch(`http://localhost:${port}/`)).rejects.toThrow()
    },
  )

  it('uses only the preview server when the other address is taken', async () => {
    const { port } = await startPreview('::1')
    await listen('127.0.0.1', port, (_req, res) => res.end('another process'))
    resolveLocalhostTo('::1')

    expect(await prerenderPage('/about')).toBe('<h1>About</h1>')
  })

  it('closes both servers when a page path is invalid', async () => {
    const { port, close } = await startPreview('::1')
    resolveLocalhostTo('127.0.0.1')

    await expect(prerenderPage('https://example.com/')).rejects.toThrow(
      'prerender page path must be relative',
    )

    expect(close).toHaveBeenCalledOnce()
    await expect(fetch(`http://localhost:${port}/`)).rejects.toThrow()
  })
})
