import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import type { AddressInfo } from 'node:net'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
}

export interface StaticServer {
  url: string
  close: () => Promise<void>
}

/**
 * Serves one built app on its own loopback origin. Cross-origin isolation
 * gives the page 5 µs timers; the variant label is injected so identical
 * builds stay byte-identical.
 */
export async function startServer(
  dir: string,
  label: string,
): Promise<StaticServer> {
  const index = fs
    .readFileSync(path.join(dir, 'index.html'), 'utf8')
    .replace(
      '</head>',
      `<meta name="tsr-bench-variant" content="${label}" /></head>`,
    )
  const server = http.createServer((request, response) => {
    let pathname: string
    try {
      pathname = decodeURIComponent(
        new URL(request.url ?? '/', 'http://localhost').pathname,
      )
    } catch {
      response.writeHead(400)
      response.end()
      return
    }
    const file = path.join(dir, path.normalize(pathname))
    const headers = {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    }
    if (
      file.startsWith(dir + path.sep) &&
      path.extname(file) &&
      path.basename(file) !== 'index.html' &&
      fs.existsSync(file) &&
      fs.statSync(file).isFile()
    ) {
      response.writeHead(200, {
        ...headers,
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      })
      fs.createReadStream(file)
        .on('error', () => response.destroy())
        .pipe(response)
      return
    }
    if (path.extname(pathname) && pathname !== '/index.html') {
      response.writeHead(404, headers)
      response.end()
      return
    }
    response.writeHead(200, {
      ...headers,
      'Content-Type': TYPES['.html'],
      'Cache-Control': 'no-cache',
    })
    response.end(index)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}
