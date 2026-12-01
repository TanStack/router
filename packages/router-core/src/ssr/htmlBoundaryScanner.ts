const textEncoder = new TextEncoder()

// Probe native Buffer.prototype.indexOf once via globalThis so bundlers do not
// inject a Buffer polyfill and polyfills like unenv/feross/buffer that reject
// plain Uint8Array needles or ignore subarray bounds fall back cleanly.
const bufferIndexOf:
  | ((this: Uint8Array, value: Uint8Array, byteOffset?: number) => number)
  | undefined = (() => {
  try {
    const indexOf = (
      globalThis as {
        Buffer?: {
          prototype?: {
            indexOf?: (
              this: Uint8Array,
              value: Uint8Array,
              byteOffset?: number,
            ) => number
          }
        }
      }
    ).Buffer?.prototype?.indexOf
    const probeHaystack = new Uint8Array([0, 1, 2, 3, 2, 3, 2, 3]).subarray(
      1,
      6,
    )
    const probeNeedle = new Uint8Array([2, 3])
    return indexOf?.call(probeHaystack, probeNeedle, 2) === 3 &&
      indexOf.call(probeHaystack, probeNeedle, 4) === -1
      ? indexOf
      : undefined
  } catch {
    return undefined
  }
})()

const MIN_FAST_SCAN_BYTES = 128

const horspoolSkipTables = new WeakMap<Uint8Array, Uint8Array>()

function getHorspoolSkipTable(pattern: Uint8Array) {
  let table = horspoolSkipTables.get(pattern)
  if (!table) {
    table = new Uint8Array(256)
    const patternLength = pattern.length
    table.fill(patternLength)
    const last = patternLength - 1
    for (let index = 0; index < last; index++) {
      table[pattern[index]!] = last - index
    }
    horspoolSkipTables.set(pattern, table)
  }
  return table
}

export function encodeUtf8(value: string) {
  return textEncoder.encode(value)
}

const DOCUMENT_CLOSE = '</body></html>'
export const SCRIPT_CLOSE = '</script>'
// Anchoring on 'm' (`ml>`) rejects non-matches inside native SIMD memchr far
// faster than '<' or 'y' across both HTML markup and prose.
export const DOCUMENT_CLOSE_ANCHOR_INDEX = DOCUMENT_CLOSE.indexOf('m')
export const SCRIPT_CLOSE_ANCHOR_INDEX = SCRIPT_CLOSE.indexOf('p')

export const DOCUMENT_CLOSE_BYTES = textEncoder.encode(DOCUMENT_CLOSE)
export const DOCUMENT_CLOSE_ANCHOR_SUFFIX = DOCUMENT_CLOSE_BYTES.subarray(
  DOCUMENT_CLOSE_ANCHOR_INDEX,
)
export const SCRIPT_CLOSE_BYTES = textEncoder.encode(SCRIPT_CLOSE)
export const SCRIPT_CLOSE_ANCHOR_SUFFIX = SCRIPT_CLOSE_BYTES.subarray(
  SCRIPT_CLOSE_ANCHOR_INDEX,
)

// Every byte of `</script>` is pairwise distinct, so the last byte of any
// chunk of length >= 9 uniquely identifies the only possible prefix or complete
// match length ending at that byte (1..9).
const SCRIPT_CLOSE_TAIL_POS = new Uint8Array(128)
for (let index = 0; index < SCRIPT_CLOSE_BYTES.length; index++) {
  SCRIPT_CLOSE_TAIL_POS[SCRIPT_CLOSE_BYTES[index]!] = index + 1
}

export function encodeIntoBoundedChunk(
  source: string,
  sourceOffset: number,
  output: Uint8Array,
  outputOffset = 0,
) {
  // Bound the slice to the remaining output capacity so large or rope strings
  // do not copy or flatten their full remaining tail on every chunk, while
  // keeping surrogate pairs intact across chunk boundaries.
  const available = output.length - outputOffset
  let sliceEnd = Math.min(source.length, sourceOffset + available)
  if (
    sliceEnd < source.length &&
    sliceEnd > sourceOffset &&
    (source.charCodeAt(sliceEnd - 1) & 0xfc00) === 0xd800 &&
    (source.charCodeAt(sliceEnd) & 0xfc00) === 0xdc00
  ) {
    sliceEnd--
  }
  if (sliceEnd === sourceOffset) {
    return { read: 0, written: 0 }
  }
  const slice =
    sourceOffset === 0 && sliceEnd === source.length
      ? source
      : source.slice(sourceOffset, sliceEnd)
  return textEncoder.encodeInto(
    slice,
    outputOffset === 0 ? output : output.subarray(outputOffset),
  )
}

/**
 * State for matching a fixed ASCII sequence across input chunks.
 *
 * The pattern must be non-empty, its first byte must be unique, and the anchor
 * index must point inside the pattern.
 */
export type ByteMatcherState = {
  readonly pattern: Uint8Array
  readonly anchorIndex: number
  readonly anchorSuffix?: Uint8Array
  matched: number
}

/** Advance matcher state and return the local offset after the first complete match. */
export function advanceByteMatcher(
  matcher: ByteMatcherState,
  value: Uint8Array,
  startIndex = 0,
  endIndex = value.length,
) {
  const { pattern, anchorIndex, anchorSuffix } = matcher
  const patternLength = pattern.length
  const firstByte = pattern[0]!
  let matched = matcher.matched
  let index = startIndex

  while (matched > 0 && index < endIndex) {
    const byte = value[index]!
    index++
    if (byte === pattern[matched]) {
      matched++
      if (matched === patternLength) {
        matcher.matched = 0
        return index
      }
    } else {
      matched = byte === firstByte ? 1 : 0
    }
  }

  if (matched > 0) {
    matcher.matched = matched
    return undefined
  }

  const matchStart = findExactBytes(
    value,
    pattern,
    index,
    anchorIndex,
    endIndex,
    anchorSuffix,
  )
  if (matchStart >= 0) {
    matcher.matched = 0
    return matchStart + patternLength
  }

  const partial = getExactBytesPrefixAtEnd(value, pattern, index, endIndex)
  matcher.matched = partial === undefined ? 0 : endIndex - partial
  return undefined
}

/**
 * O(1) tail update for `</script>` while hydration is waiting with nothing
 * queued. Updates `matcher.matched` for any trailing prefix and returns `true`
 * when `value[startIndex..endIndex)` ends with a complete `</script>`.
 */
export function advanceScriptCloseTail(
  matcher: ByteMatcherState,
  value: Uint8Array,
  startIndex = 0,
  endIndex = value.length,
) {
  const length = endIndex - startIndex
  if (length <= 0) {
    return false
  }

  const patternLength = SCRIPT_CLOSE_BYTES.length
  if (length >= patternLength) {
    const lastByte = value[endIndex - 1]!
    const pos = lastByte < 128 ? SCRIPT_CLOSE_TAIL_POS[lastByte]! : 0
    if (pos === 0) {
      matcher.matched = 0
      return false
    }
    const candidateStart = endIndex - pos
    for (let index = 0; index < pos - 1; index++) {
      if (value[candidateStart + index] !== SCRIPT_CLOSE_BYTES[index]) {
        matcher.matched = 0
        return false
      }
    }
    if (pos === patternLength) {
      matcher.matched = 0
      return true
    }
    matcher.matched = pos
    return false
  }

  let matched = matcher.matched
  let ended = false
  const firstByte = SCRIPT_CLOSE_BYTES[0]!
  for (let index = startIndex; index < endIndex; index++) {
    const byte = value[index]!
    if (byte === SCRIPT_CLOSE_BYTES[matched]) {
      matched++
      if (matched === patternLength) {
        matched = 0
        ended = index === endIndex - 1
      }
    } else {
      matched = byte === firstByte ? 1 : 0
      ended = false
    }
  }
  matcher.matched = matched
  return ended
}

/** Find a complete fixed sequence that is contained in one byte chunk. */
export function findExactBytes(
  value: Uint8Array,
  pattern: Uint8Array,
  startIndex = 0,
  anchorIndex = 0,
  endIndex = value.length,
  anchorSuffix?: Uint8Array,
) {
  const patternLength = pattern.length
  const scanLength = endIndex - startIndex
  if (scanLength < patternLength) {
    return -1
  }

  if (scanLength >= MIN_FAST_SCAN_BYTES) {
    if (bufferIndexOf) {
      const haystack =
        endIndex === value.length ? value : value.subarray(0, endIndex)
      const suffix =
        anchorSuffix ??
        (anchorIndex === 0 ? pattern : pattern.subarray(anchorIndex))
      const maxAnchor = endIndex - suffix.length
      let anchor = bufferIndexOf.call(
        haystack,
        suffix,
        startIndex + anchorIndex,
      )
      while (anchor >= 0 && anchor <= maxAnchor) {
        const candidate = anchor - anchorIndex
        let patternIndex = 0
        while (
          patternIndex < anchorIndex &&
          value[candidate + patternIndex] === pattern[patternIndex]
        ) {
          patternIndex++
        }
        if (patternIndex === anchorIndex) {
          return candidate
        }
        anchor = bufferIndexOf.call(haystack, suffix, anchor + 1)
      }
      return -1
    }

    if (patternLength >= 2) {
      const last = patternLength - 1
      const lastByte = pattern[last]!
      const skip = getHorspoolSkipTable(pattern)
      let index = startIndex + last
      while (index < endIndex) {
        const byte = value[index]!
        if (byte === lastByte) {
          const candidate = index - last
          let matchIndex = last - 1
          while (
            matchIndex >= 0 &&
            value[candidate + matchIndex] === pattern[matchIndex]
          ) {
            matchIndex--
          }
          if (matchIndex < 0) {
            return candidate
          }
        }
        index += skip[byte]!
      }
      return -1
    }
  }

  const anchorByte = pattern[anchorIndex]!
  const maxAnchor = endIndex - (patternLength - anchorIndex)
  for (let anchor = startIndex + anchorIndex; anchor <= maxAnchor; anchor++) {
    if (value[anchor] !== anchorByte) {
      continue
    }
    const candidate = anchor - anchorIndex
    let patternIndex = 0
    while (
      patternIndex < patternLength &&
      value[candidate + patternIndex] === pattern[patternIndex]
    ) {
      patternIndex++
    }
    if (patternIndex === patternLength) {
      return candidate
    }
  }
  return -1
}

/**
 * Find the longest suffix that can become the fixed sequence in the next
 * chunk. The returned index starts that suffix.
 */
export function getExactBytesPrefixAtEnd(
  value: Uint8Array,
  pattern: Uint8Array,
  startIndex = 0,
  endIndex = value.length,
) {
  const maxLength = Math.min(pattern.length - 1, endIndex - startIndex)
  const firstByte = pattern[0]!
  for (
    let candidateStart = endIndex - maxLength;
    candidateStart < endIndex;
    candidateStart++
  ) {
    if (value[candidateStart] !== firstByte) {
      continue
    }
    const length = endIndex - candidateStart
    let index = 1
    while (index < length && value[candidateStart + index] === pattern[index]) {
      index++
    }
    if (index === length) {
      return candidateStart
    }
  }
  return undefined
}
