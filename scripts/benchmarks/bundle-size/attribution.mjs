import fs from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { deflateRawSync, gzip, gzipSync } from 'node:zlib'

import { repoRoot } from './git-diff.mjs'

const gzipAsync = promisify(gzip)

// gzip adds a 10-byte header and an 8-byte trailer around the deflate stream.
const GZIP_FRAMING_BYTES = 18
const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const BASE64_CODES = new Int8Array(128).fill(-1)
for (let i = 0; i < BASE64.length; i++) {
  BASE64_CODES[BASE64.charCodeAt(i)] = i
}

/**
 * @param {string} segment
 * @returns {number[]}
 */
export function decodeVlq(segment) {
  const values = []
  let value = 0
  let shift = 0

  for (let i = 0; i < segment.length; i++) {
    const code = segment.charCodeAt(i)
    let digit = code < 128 ? BASE64_CODES[code] : -1
    if (digit < 0) {
      continue
    }
    const continuation = digit & 32
    digit &= 31
    value += digit << shift
    if (continuation) {
      shift += 5
      continue
    }
    const negative = value & 1
    value >>= 1
    values.push(negative ? -value : value)
    value = 0
    shift = 0
  }

  return values
}

/**
 * Decodes source map mappings into absolute segments per generated line.
 * @param {string} mappings
 * @returns {Array<Array<[number] | [number, number, number, number]>>}
 *   `[column]` or `[column, sourceIndex, line, column]`, all 0-based
 */
export function decodeMappings(mappings) {
  let sourceIndex = 0
  let sourceLine = 0
  let sourceColumn = 0
  return mappings.split(';').map((line) => {
    let column = 0
    /** @type {Array<[number] | [number, number, number, number]>} */
    const segments = []
    for (const segment of line.split(',')) {
      if (!segment) {
        continue
      }
      const values = decodeVlq(segment)
      column += values[0]
      if (values.length >= 4) {
        sourceIndex += values[1]
        sourceLine += values[2]
        sourceColumn += values[3]
        segments.push([column, sourceIndex, sourceLine, sourceColumn])
      } else {
        segments.push([column])
      }
    }
    return segments.sort((a, b) => a[0] - b[0])
  })
}

/**
 * UTF-8 byte offset of each UTF-16 index in `text`.
 * @param {string} text
 */
function byteOffsets(text) {
  const offsets = new Uint32Array(text.length + 1)
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    offsets[i] = bytes
    const code = text.charCodeAt(i)
    // Surrogate halves together encode to 4 bytes.
    bytes +=
      code < 0x80
        ? 1
        : code < 0x800
          ? 2
          : code >= 0xd800 && code < 0xe000
            ? 2
            : 3
  }
  offsets[text.length] = bytes
  return offsets
}

/**
 * @typedef {object} MappedRange
 * @property {number} start byte offset in the generated file
 * @property {number} end
 * @property {string | undefined} source repo-relative source, undefined when unmapped
 * @property {number} line 0-based original line
 * @property {number} column 0-based original column (UTF-16)
 */

/**
 * Splits a generated file into byte ranges, each owned by the mapping segment
 * that starts it.
 * @param {string} code
 * @param {{mappings: string, sources: string[]}} map with sources already normalized
 * @returns {MappedRange[]}
 */
export function mapRanges(code, map) {
  const offsets = byteOffsets(code)
  const lines = decodeMappings(map.mappings)
  /** @type {MappedRange[]} */
  const ranges = []
  let lineStart = 0
  const codeLines = code.split('\n')
  for (let lineIndex = 0; lineIndex < codeLines.length; lineIndex++) {
    // Include the newline in the line's last range.
    const lineEnd = Math.min(
      lineStart + codeLines[lineIndex].length + 1,
      code.length,
    )
    const segments = lines[lineIndex] || []
    let cursor = lineStart
    /** @type {MappedRange | undefined} */
    let owner
    for (const segment of segments) {
      const at = Math.min(lineStart + segment[0], lineEnd)
      if (at > cursor) {
        ranges.push({
          start: offsets[cursor],
          end: offsets[at],
          source: owner?.source,
          line: owner?.line ?? 0,
          column: owner?.column ?? 0,
        })
        cursor = at
      }
      owner =
        segment.length === 4
          ? {
              start: 0,
              end: 0,
              source: map.sources[segment[1]],
              line: segment[2],
              column: segment[3],
            }
          : undefined
    }
    if (lineEnd > cursor) {
      ranges.push({
        start: offsets[cursor],
        end: offsets[lineEnd],
        source: owner?.source,
        line: owner?.line ?? 0,
        column: owner?.column ?? 0,
      })
    }
    lineStart = lineEnd
  }
  return ranges
}

/** @param {string} source */
function displaySource(source) {
  const nodeModules = source.lastIndexOf('node_modules/')
  return nodeModules === -1 ? source : source.slice(nodeModules)
}

/**
 * Normalizes a source map's `sources` array to repo-relative paths
 * (dependencies shortened to `node_modules/<name>/...`).
 * @param {any} map
 * @param {string} mapDir directory the source map's relative sources resolve against
 * @returns {{sources: string[], contents: Map<string, string>}}
 */
export function normalizeMapSources(map, mapDir) {
  /** @type {Map<string, string>} */
  const contents = new Map()
  const sources = (map.sources || []).map(
    (/** @type {string} */ source, /** @type {number} */ index) => {
      const absolute = path.resolve(mapDir, map.sourceRoot || '', source)
      const normalized = displaySource(
        source.startsWith('\0') || /^[a-z-]+:/.test(source)
          ? source
          : path.relative(repoRoot, absolute).split(path.sep).join('/'),
      )
      const content = map.sourcesContent?.[index]
      if (typeof content === 'string') {
        contents.set(normalized, content)
      }
      return normalized
    },
  )
  return { sources, contents }
}

/**
 * Reads a generated file and its hidden source map, normalizing sources to
 * repo-relative paths (dependencies shortened to `node_modules/<name>/...`).
 * @param {string} file absolute path of the emitted JS
 */
export function readMappedFile(file) {
  const code = fs.readFileSync(file, 'utf8')
  const mapPath = `${file}.map`
  if (!fs.existsSync(mapPath)) {
    throw new Error(`Missing source map: ${mapPath}`)
  }
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
  const { sources, contents } = normalizeMapSources(map, path.dirname(mapPath))
  return {
    code,
    ranges: mapRanges(code, { mappings: map.mappings || '', sources }),
    contents,
  }
}

/**
 * Reads only the normalized source paths from `.map` files on disk, without
 * decoding mappings or running deflate.
 * @param {string} baseDir
 * @param {string[]} files
 * @returns {Set<string>}
 */
export function readMappedSources(baseDir, files) {
  /** @type {Set<string>} */
  const result = new Set()
  for (const file of files) {
    const mapPath = path.join(baseDir, `${file}.map`)
    if (!fs.existsSync(mapPath)) {
      throw new Error(`Missing source map: ${mapPath}`)
    }
    const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
    const { sources } = normalizeMapSources(map, path.dirname(mapPath))
    for (const source of sources) {
      result.add(source)
    }
  }
  return result
}

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
]
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5,
  5, 5, 0,
]
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11,
  11, 12, 12, 13, 13,
]
const CODE_LENGTH_ORDER = [
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
]

/** @param {number[]} lengths */
function huffman(lengths) {
  const count = new Uint16Array(16)
  for (const length of lengths) {
    count[length]++
  }
  count[0] = 0
  const offsets = new Uint16Array(16)
  for (let length = 1; length < 16; length++) {
    offsets[length] = offsets[length - 1] + count[length - 1]
  }
  const symbols = new Uint16Array(lengths.length)
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    if (lengths[symbol]) {
      symbols[offsets[lengths[symbol]]++] = symbol
    }
  }
  return { count, symbols }
}

const FIXED_LITERALS = huffman(
  Array.from({ length: 288 }, (_, i) =>
    i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8,
  ),
)
const FIXED_DISTANCES = huffman(Array.from({ length: 30 }, () => 5))

/**
 * Attributes every bit of the gzip output to the input bytes it encodes, by
 * decoding the deflate stream: literals cost their code length, matches split
 * their length/distance codes evenly across the copied bytes, and block
 * headers are spread over the block's bytes. The costs sum to the gzip size.
 * @param {Buffer} input
 * @returns {{costs: Float64Array, gzipBytes: number}} costs in bytes per input byte
 */
export function gzipByteCosts(input) {
  const stream = deflateRawSync(input)
  const bits = new Float64Array(input.length)
  let bitPos = 0

  /** @param {number} n */
  function read(n) {
    let value = 0
    for (let i = 0; i < n; i++) {
      value |= ((stream[bitPos >> 3] >> (bitPos & 7)) & 1) << i
      bitPos++
    }
    return value
  }

  /** @param {{count: Uint16Array, symbols: Uint16Array}} table */
  function decode(table) {
    let code = 0
    let first = 0
    let index = 0
    for (let length = 1; length < 16; length++) {
      code |= read(1)
      const count = table.count[length]
      if (code - count < first) {
        return table.symbols[index + (code - first)]
      }
      index += count
      first = (first + count) << 1
      code <<= 1
    }
    throw new Error('Invalid deflate stream')
  }

  /**
   * @param {number} from
   * @param {number} to
   * @param {number} amount
   */
  function spread(from, to, amount) {
    if (to > from) {
      const share = amount / (to - from)
      for (let i = from; i < to; i++) {
        bits[i] += share
      }
    }
  }

  let out = 0
  let final = 0
  while (!final) {
    const blockStart = bitPos
    const blockOut = out
    final = read(1)
    const type = read(2)
    if (type === 0) {
      bitPos = (bitPos + 7) & ~7
      const length = read(16)
      read(16)
      for (let i = 0; i < length; i++) {
        bits[out++] = 8
      }
      bitPos += length * 8
      spread(blockOut, out, bitPos - blockStart - length * 8)
      continue
    }
    let literals = FIXED_LITERALS
    let distances = FIXED_DISTANCES
    if (type === 2) {
      const literalCount = read(5) + 257
      const distanceCount = read(5) + 1
      const codeLengthCount = read(4) + 4
      const codeLengths = new Array(19).fill(0)
      for (let i = 0; i < codeLengthCount; i++) {
        codeLengths[CODE_LENGTH_ORDER[i]] = read(3)
      }
      const lengthTable = huffman(codeLengths)
      /** @type {number[]} */
      const lengths = []
      while (lengths.length < literalCount + distanceCount) {
        const symbol = decode(lengthTable)
        if (symbol < 16) {
          lengths.push(symbol)
        } else if (symbol === 16) {
          const previous = lengths[lengths.length - 1]
          for (let n = 3 + read(2); n > 0; n--) {
            lengths.push(previous)
          }
        } else {
          for (let n = symbol === 17 ? 3 + read(3) : 11 + read(7); n > 0; n--) {
            lengths.push(0)
          }
        }
      }
      literals = huffman(lengths.slice(0, literalCount))
      distances = huffman(lengths.slice(literalCount))
    } else if (type !== 1) {
      throw new Error('Invalid deflate block type')
    }
    let overhead = bitPos - blockStart
    for (;;) {
      const symbolStart = bitPos
      const symbol = decode(literals)
      if (symbol < 256) {
        bits[out++] += bitPos - symbolStart
      } else if (symbol === 256) {
        overhead += bitPos - symbolStart
        break
      } else {
        const lengthCode = symbol - 257
        const length = LENGTH_BASE[lengthCode] + read(LENGTH_EXTRA[lengthCode])
        const distanceCode = decode(distances)
        read(DIST_EXTRA[distanceCode])
        spread(out, out + length, bitPos - symbolStart)
        out += length
      }
    }
    spread(blockOut, out, overhead)
  }

  if (out !== input.length) {
    throw new Error(`Decoded ${out} bytes, expected ${input.length}`)
  }
  const gzipBytes = stream.length + GZIP_FRAMING_BYTES
  // Final-byte padding and gzip framing are spread over the whole file.
  spread(0, input.length, gzipBytes * 8 - bitPos)
  for (let i = 0; i < input.length; i++) {
    bits[i] /= 8
  }
  return { costs: bits, gzipBytes }
}

/**
 * Builds a buffer with `ranges` deleted from `input`.
 * @param {Buffer} input
 * @param {Array<{start: number, end: number}>} ranges
 */
function sliceWithoutRanges(input, ranges) {
  if (ranges.length === 0) {
    return input
  }
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  let total = 0
  let cursor = 0
  for (const range of sorted) {
    if (range.start > cursor) {
      total += range.start - cursor
    }
    cursor = Math.max(cursor, range.end)
  }
  total += input.length - cursor
  const out = Buffer.allocUnsafe(total)
  let outPos = 0
  cursor = 0
  for (const range of sorted) {
    if (range.start > cursor) {
      outPos += input.copy(out, outPos, cursor, range.start)
    }
    cursor = Math.max(cursor, range.end)
  }
  if (cursor < input.length) {
    input.copy(out, outPos, cursor)
  }
  return out
}

/**
 * gzip bytes saved by deleting `ranges` from `input`.
 * @param {Buffer} input
 * @param {number} gzipBytes gzip size of `input`
 * @param {Array<{start: number, end: number}>} ranges
 */
export function marginalGzipBytes(input, gzipBytes, ranges) {
  if (ranges.length === 0) {
    return 0
  }
  return gzipBytes - gzipSync(sliceWithoutRanges(input, ranges)).length
}

/**
 * @typedef {object} Region
 * @property {number} start UTF-16 offset in the source
 * @property {number} end
 * @property {string} name
 * @property {number} line 1-based start line
 */

/** @type {any} */
let typescript
function loadTypeScript() {
  typescript ??= createRequire(path.join(repoRoot, 'package.json'))(
    'typescript',
  )
  return typescript
}

/** @type {WeakMap<Region[], Uint32Array>} */
const prefixMaxEnds = new WeakMap()

/**
 * Finds named functions, methods, classes, and top-level declarations, so a
 * source position can be attributed to the innermost named region.
 * @param {string} fileName
 * @param {string} text
 * @returns {{regions: Region[], lineStarts: readonly number[]}}
 */
export function findRegions(fileName, text) {
  const ts = loadTypeScript()
  const kind = /\.tsx$/.test(fileName)
    ? ts.ScriptKind.TSX
    : /\.[cm]?ts$/.test(fileName)
      ? ts.ScriptKind.TS
      : /\.jsx$/.test(fileName)
        ? ts.ScriptKind.JSX
        : ts.ScriptKind.JS
  const sourceFile = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    false,
    kind,
  )
  /** @type {Region[]} */
  const regions = []

  /**
   * @param {any} node
   * @param {number} depth
   */
  function nameOf(node, depth) {
    const isFunctionValue =
      node.initializer &&
      (ts.isArrowFunction(node.initializer) ||
        ts.isFunctionExpression(node.initializer) ||
        ts.isClassExpression(node.initializer))
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isGetAccessor(node) ||
      ts.isSetAccessor(node)
    ) {
      return node.name?.getText(sourceFile) ?? 'default'
    }
    if (ts.isConstructorDeclaration(node)) {
      return 'constructor'
    }
    if (ts.isVariableDeclaration(node)) {
      return isFunctionValue || depth === 3
        ? node.name.getText(sourceFile)
        : undefined
    }
    if (ts.isPropertyDeclaration(node) || ts.isPropertyAssignment(node)) {
      return isFunctionValue ? node.name.getText(sourceFile) : undefined
    }
    return undefined
  }

  /**
   * @param {any} node
   * @param {string | undefined} parent
   * @param {number} depth
   */
  function visit(node, parent, depth) {
    const name = nameOf(node, depth)
    let qualified = parent
    if (name !== undefined) {
      const start = node.getStart(sourceFile)
      const regionName = parent ? `${parent}.${name}` : name
      qualified = regionName
      regions.push({
        start,
        end: node.end,
        name: regionName,
        line: sourceFile.getLineAndCharacterOfPosition(start).line + 1,
      })
    }
    ts.forEachChild(node, (/** @type {any} */ child) =>
      visit(child, qualified, depth + 1),
    )
  }
  visit(sourceFile, undefined, 0)

  // `regions` is in AST pre-order (sorted by `start`, properly nested).
  const maxEnd = new Uint32Array(regions.length)
  let runningMax = 0
  for (let i = 0; i < regions.length; i++) {
    if (regions[i].end > runningMax) {
      runningMax = regions[i].end
    }
    maxEnd[i] = runningMax
  }
  prefixMaxEnds.set(regions, maxEnd)

  return { regions, lineStarts: sourceFile.getLineStarts() }
}

/**
 * @param {Region[]} regions
 * @param {number} offset
 */
export function innermostRegion(regions, offset) {
  const maxEnd = prefixMaxEnds.get(regions)
  if (maxEnd && regions.length > 0) {
    // Binary search for the last region with region.start <= offset.
    let lo = 0
    let hi = regions.length - 1
    let idx = -1
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      if (regions[mid].start <= offset) {
        idx = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    /** @type {Region | undefined} */
    let best
    for (let i = idx; i >= 0; i--) {
      if (maxEnd[i] <= offset) {
        break
      }
      const region = regions[i]
      if (
        offset < region.end &&
        (!best || region.end - region.start < best.end - best.start)
      ) {
        best = region
        // In nested pre-order, once we've moved past equal-start siblings,
        // earlier regions can only be strictly larger enclosing ancestors.
        if (i === 0 || regions[i - 1].start < region.start) {
          break
        }
      }
    }
    return best
  }

  /** @type {Region | undefined} */
  let best
  for (const region of regions) {
    if (
      region.start <= offset &&
      offset < region.end &&
      (!best || region.end - region.start < best.end - best.start)
    ) {
      best = region
    }
  }
  return best
}

/**
 * @typedef {object} Chunk
 * @property {string} file
 * @property {Buffer} bytes
 * @property {MappedRange[]} ranges
 * @property {Map<string, string>} contents
 * @property {Float64Array} costs
 * @property {number} gzipBytes
 */

/**
 * Builds a `Chunk` directly from in-memory JS code and a source map object.
 * @param {string} file relative chunk path
 * @param {string} code
 * @param {any} map
 * @param {string} mapDir directory the source map's relative sources resolve against
 * @returns {Chunk}
 */
export function buildChunk(file, code, map, mapDir) {
  const { sources, contents } = normalizeMapSources(map, mapDir)
  const ranges = mapRanges(code, { mappings: map.mappings || '', sources })
  const bytes = Buffer.from(code)
  const { costs, gzipBytes } = gzipByteCosts(bytes)
  return { file, bytes, ranges, contents, costs, gzipBytes }
}

/**
 * Loads emitted JS files with source maps and per-byte gzip costs.
 * @param {string} baseDir directory the file list is relative to
 * @param {string[]} files
 * @returns {Chunk[]}
 */
export function loadChunks(baseDir, files) {
  return files.map((file) => {
    const { code, ranges, contents } = readMappedFile(path.join(baseDir, file))
    const bytes = Buffer.from(code)
    const { costs, gzipBytes } = gzipByteCosts(bytes)
    return { file, bytes, ranges, contents, costs, gzipBytes }
  })
}

/**
 * @typedef {object} Group
 * @property {string} key
 * @property {number} initialRawBytes
 * @property {number} rawBytes
 * @property {number} gzipCost
 * @property {Map<Chunk, Array<{start: number, end: number}>>} ranges
 * @property {number} [marginalGzip]
 */

/**
 * Groups mapped ranges by `keyOf` and sums raw bytes and gzip cost.
 * @param {Chunk[]} chunks
 * @param {string[]} initialJsFiles
 * @param {(range: MappedRange, chunk: Chunk) => string | undefined} keyOf
 *   return undefined to skip a range
 * @returns {Map<string, Group>}
 */
export function groupRanges(chunks, initialJsFiles, keyOf) {
  /** @type {Map<string, Group>} */
  const groups = new Map()
  for (const chunk of chunks) {
    const initial = initialJsFiles.includes(chunk.file)
    for (const range of chunk.ranges) {
      const key = keyOf(range, chunk)
      if (key === undefined) {
        continue
      }
      let group = groups.get(key)
      if (!group) {
        group = {
          key,
          initialRawBytes: 0,
          rawBytes: 0,
          gzipCost: 0,
          ranges: new Map(),
        }
        groups.set(key, group)
      }
      let cost = 0
      for (let i = range.start; i < range.end; i++) {
        cost += chunk.costs[i]
      }
      group.rawBytes += range.end - range.start
      if (initial) {
        group.initialRawBytes += range.end - range.start
      }
      group.gzipCost += cost
      const list = group.ranges.get(chunk) || []
      list.push(range)
      group.ranges.set(chunk, list)
    }
  }
  return groups
}

/**
 * Sets `marginalGzip`: the gzip bytes saved by deleting the group's bytes
 * from every chunk it appears in.
 * @param {Group} group
 */
export function addMarginal(group) {
  let total = 0
  for (const [chunk, ranges] of group.ranges) {
    total += marginalGzipBytes(chunk.bytes, chunk.gzipBytes, ranges)
  }
  group.marginalGzip = total
}

/**
 * Computes `marginalGzip` for all `groups` on the libuv threadpool. A fixed
 * number of workers keeps only that many chunk copies in memory at once.
 * @param {Group[]} groups
 */
export async function addMarginalAll(groups) {
  const jobs = groups.flatMap((group) => {
    group.marginalGzip = 0
    return [...group.ranges].map(([chunk, ranges]) => ({
      group,
      chunk,
      ranges,
    }))
  })
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const { group, chunk, ranges } = jobs[next++]
      const compressed = await gzipAsync(
        sliceWithoutRanges(chunk.bytes, ranges),
      )
      group.marginalGzip += chunk.gzipBytes - compressed.length
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker))
}

/**
 * The emitted code attributed to a group: adjacent ranges are merged and
 * gaps between them are shown as `…`. Text longer than `maxChars` is cut.
 * @param {Group} group
 * @param {number} maxChars
 * @returns {Array<{file: string, offset: number, text: string}>}
 */
export function emittedSnippets(group, maxChars) {
  return [...group.ranges].map(([chunk, ranges]) => {
    const sorted = [...ranges].sort((a, b) => a.start - b.start)
    let text = ''
    let end = sorted[0].start
    for (const range of sorted) {
      if (range.start > end) {
        text += '…'
      }
      text += chunk.bytes.toString('utf8', range.start, range.end)
      end = Math.max(end, range.end)
    }
    return {
      file: chunk.file,
      offset: sorted[0].start,
      text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text,
    }
  })
}

/**
 * Formats rows as a plain text table. Columns listed in `rightAligned` are
 * padded on the left.
 * @param {string[]} headers
 * @param {Array<Array<string | number>>} rows
 * @param {Set<number>} [rightAligned]
 */
export function formatTable(headers, rows, rightAligned = new Set()) {
  const cells = [headers, ...rows.map((row) => row.map(String))]
  const widths = headers.map((_, column) =>
    Math.max(...cells.map((row) => row[column].length)),
  )
  return cells
    .map((row) =>
      row
        .map((cell, column) =>
          column === row.length - 1
            ? cell
            : rightAligned.has(column)
              ? cell.padStart(widths[column])
              : cell.padEnd(widths[column]),
        )
        .join('  ')
        .trimEnd(),
    )
    .join('\n')
}
