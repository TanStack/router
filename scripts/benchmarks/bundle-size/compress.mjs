import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, brotliCompressSync, gzip, gzipSync } from 'node:zlib'

const gzipAsync = promisify(gzip)
const brotliCompressAsync = promisify(brotliCompress)

function sumSizes(files) {
  let rawBytes = 0
  let gzipBytes = 0
  let brotliBytes = 0

  for (const file of files) {
    rawBytes += file.rawBytes
    gzipBytes += file.gzipBytes
    brotliBytes += file.brotliBytes
  }

  return { rawBytes, gzipBytes, brotliBytes, files }
}

// Keep the cache local to one measurement: rebuilds can reuse filenames.
export function measureFileSizes(
  baseDir,
  jsFiles,
  initialJsFiles,
  onTiming,
  { brotli = true } = {},
) {
  const measured = new Map()
  let gzipMs = 0
  let brotliMs = 0

  function measureFile(file) {
    let sizes = measured.get(file)
    if (sizes) {
      return sizes
    }

    const content = fs.readFileSync(path.join(baseDir, file))
    const gzipStarted = onTiming ? performance.now() : 0
    let gzipBytes
    try {
      gzipBytes = gzipSync(content).byteLength
    } finally {
      if (onTiming) {
        gzipMs += performance.now() - gzipStarted
      }
    }
    let brotliBytes = 0
    if (brotli) {
      const brotliStarted = onTiming ? performance.now() : 0
      try {
        brotliBytes = brotliCompressSync(content).byteLength
      } finally {
        if (onTiming) {
          brotliMs += performance.now() - brotliStarted
        }
      }
    }

    sizes = { file, rawBytes: content.byteLength, gzipBytes, brotliBytes }
    measured.set(file, sizes)
    return sizes
  }

  try {
    const sizes = sumSizes(jsFiles.map(measureFile))
    const initialSizes = sumSizes(initialJsFiles.map(measureFile))
    return { sizes, initialSizes }
  } finally {
    onTiming?.('gzip', gzipMs)
    onTiming?.('brotli', brotliMs)
  }
}

/**
 * Compresses in-memory JS buffers in parallel on the libuv threadpool.
 * @param {Map<string, Buffer>} buffers
 * @param {string[]} jsFiles
 * @param {string[]} initialJsFiles
 * @param {{brotli?: boolean}} [options]
 */
export async function measureBuffers(
  buffers,
  jsFiles,
  initialJsFiles,
  { brotli = true } = {},
) {
  const uniqueFiles = [...new Set([...jsFiles, ...initialJsFiles])]
  const entries = await Promise.all(
    uniqueFiles.map(async (file) => {
      const content = buffers.get(file)
      if (!content) {
        throw new Error(`Missing in-memory bundle file: ${file}`)
      }
      const [gzipBuf, brotliBuf] = await Promise.all([
        gzipAsync(content),
        brotli ? brotliCompressAsync(content) : undefined,
      ])
      return [
        file,
        {
          file,
          rawBytes: content.byteLength,
          gzipBytes: gzipBuf.byteLength,
          brotliBytes: brotliBuf ? brotliBuf.byteLength : 0,
        },
      ]
    }),
  )
  const measured = new Map(entries)
  const lookup = (/** @type {string} */ file) =>
    /** @type {any} */ (measured.get(file))
  return {
    sizes: sumSizes(jsFiles.map(lookup)),
    initialSizes: sumSizes(initialJsFiles.map(lookup)),
  }
}
