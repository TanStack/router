import { once } from 'node:events'
import { createServer } from 'node:http'
import { VITE_ENVIRONMENT_NAMES } from '../constants'
import { prerender } from '../prerender'
import type { Server } from 'node:http'
import type { PrerenderHandler } from '../prerender'
import type { TanStackStartOutputConfig } from '../schema'
import type { PreviewServer, ResolvedConfig, ViteBuilder } from 'vite'

export async function prerenderWithVite({
  startConfig,
  builder,
}: {
  startConfig: TanStackStartOutputConfig
  builder: ViteBuilder
}) {
  const serverEnv = builder.environments[VITE_ENVIRONMENT_NAMES.server]

  if (!serverEnv) {
    throw new Error(
      `Vite's "${VITE_ENVIRONMENT_NAMES.server}" environment not found`,
    )
  }

  const clientEnv = builder.environments[VITE_ENVIRONMENT_NAMES.client]
  if (!clientEnv) {
    throw new Error(
      `Vite's "${VITE_ENVIRONMENT_NAMES.client}" environment not found`,
    )
  }

  const outputDir = clientEnv.config.build.outDir

  process.env.TSS_PRERENDERING = 'true'
  process.env.TSS_CLIENT_OUTPUT_DIR = outputDir

  const previewServer = await startPreviewServer(serverEnv.config)
  const baseUrl = getResolvedUrl(previewServer)
  const otherLoopbackServer = await serveOtherLoopback(previewServer, baseUrl)

  const handler: PrerenderHandler = {
    getClientOutputDirectory() {
      return outputDir
    },
    getOrigin() {
      return baseUrl.origin
    },
    request(path, options) {
      const url = new URL(path, baseUrl)
      if (url.origin !== baseUrl.origin) {
        throw new Error(`Prerender request URL must be relative: ${path}`)
      }
      return fetch(new Request(url, options))
    },
    close() {
      otherLoopbackServer?.close()
      otherLoopbackServer?.closeAllConnections()
      return previewServer.close()
    },
  }

  return prerender({
    startConfig,
    handler,
  })
}

async function startPreviewServer(
  viteConfig: ResolvedConfig,
): Promise<PreviewServer> {
  const vite = await import('vite')

  try {
    return await vite.preview({
      configFile: viteConfig.configFile,
      preview: {
        port: 0,
        open: false,
      },
    })
  } catch (error) {
    throw new Error(
      'Failed to start the Vite preview server for prerendering',
      {
        cause: error,
      },
    )
  }
}

function getResolvedUrl(previewServer: PreviewServer): URL {
  const baseUrl = previewServer.resolvedUrls?.local[0]

  if (!baseUrl) {
    throw new Error('No resolved URL is available from the Vite preview server')
  }

  return new URL(baseUrl)
}

const otherLoopback: Record<string, string | undefined> = {
  '::1': '127.0.0.1',
  '127.0.0.1': '::1',
}

/**
 * Vite listens on only one of the addresses of `localhost`, but a request to `localhost`
 * can go to the other one: in a container without IPv6, or when a busy process makes Node
 * give up on the first address. So answer on both.
 */
async function serveOtherLoopback(
  previewServer: PreviewServer,
  baseUrl: URL,
): Promise<Server | undefined> {
  if (baseUrl.protocol !== 'http:' || baseUrl.hostname !== 'localhost') {
    return undefined
  }

  const address = previewServer.httpServer.address()
  if (!address || typeof address === 'string') {
    return undefined
  }

  const host = otherLoopback[address.address]
  if (!host) {
    return undefined
  }

  const server = createServer(previewServer.middlewares)
  try {
    server.listen(address.port, host)
    await once(server, 'listening')
    return server
  } catch {
    // The address doesn't exist here or the port is taken.
    return undefined
  }
}
