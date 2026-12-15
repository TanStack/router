import { Buffer } from 'node:buffer'

const textEncoder = new TextEncoder()
const MIN_BUFFER_SCAN_BYTES = 128
const MAX_BUFFER_INDEX_OF_OFFSET = 0x7fffffff

export function encodeUtf8(value: string) {
  return textEncoder.encode(value)
}

const DOCUMENT_CLOSE = '</body></html>'
export const SCRIPT_CLOSE = '</script>'
// Short (< 7 byte) needles keep Buffer.prototype.indexOf on Node's SIMD memchr
// path, and 'm' ('ml>') / 'c' ('cript>') occur far less often in HTML markup
// than '<', 'y', or 'p'.
export const DOCUMENT_CLOSE_ANCHOR_INDEX = DOCUMENT_CLOSE.indexOf('m')
export const SCRIPT_CLOSE_ANCHOR_INDEX = SCRIPT_CLOSE.indexOf('c')

export const DOCUMENT_CLOSE_BYTES = textEncoder.encode(DOCUMENT_CLOSE)
export const DOCUMENT_CLOSE_ANCHOR_NEEDLE: Uint8Array = Buffer.from(
  DOCUMENT_CLOSE.slice(DOCUMENT_CLOSE_ANCHOR_INDEX),
)
export const SCRIPT_CLOSE_BYTES = textEncoder.encode(SCRIPT_CLOSE)
export const SCRIPT_CLOSE_ANCHOR_NEEDLE: Uint8Array = Buffer.from(
  SCRIPT_CLOSE.slice(SCRIPT_CLOSE_ANCHOR_INDEX),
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
  // do not copy or flatten their full remaining tail on every chunk. Every
  // UTF-16 code unit encodes to at least 1 UTF-8 byte, so at most 1 byte
  // remains at a split trailing high surrogate and encodeInto stops before it.
  const available = output.length - outputOffset
  const sliceEnd = Math.min(source.length, sourceOffset + available)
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
  readonly anchorNeedle?: Uint8Array
  matched: number
}

/** Advance matcher state and return the local offset after the first complete match. */
export function advanceByteMatcher(
  matcher: ByteMatcherState,
  value: Uint8Array,
  startIndex = 0,
  endIndex = value.length,
) {
  const { pattern, anchorIndex, anchorNeedle } = matcher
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
    anchorNeedle,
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
  anchorNeedle?: Uint8Array,
) {
  const patternLength = pattern.length
  const scanLength = endIndex - startIndex
  if (scanLength < patternLength) {
    return -1
  }

  const maxAnchor = endIndex - (patternLength - anchorIndex)
  if (
    scanLength >= MIN_BUFFER_SCAN_BYTES &&
    endIndex <= MAX_BUFFER_INDEX_OF_OFFSET
  ) {
    const haystack =
      endIndex === value.length ? value : value.subarray(0, endIndex)
    const needle =
      anchorNeedle ??
      (anchorIndex === 0 ? pattern : pattern.subarray(anchorIndex))
    let anchor = Buffer.prototype.indexOf.call(
      haystack as Buffer,
      needle,
      startIndex + anchorIndex,
    )
    while (anchor >= 0 && anchor <= maxAnchor) {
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
      anchor = Buffer.prototype.indexOf.call(
        haystack as Buffer,
        needle,
        anchor + 1,
      )
    }
    return -1
  }

  const anchorByte = pattern[anchorIndex]!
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

const prefixTailMaxLengths = new WeakMap<Uint8Array, Uint32Array>()

function getPrefixTailMaxLengths(pattern: Uint8Array) {
  let table = prefixTailMaxLengths.get(pattern)
  if (!table) {
    table = new Uint32Array(256)
    for (let index = 0; index < pattern.length - 1; index++) {
      table[pattern[index]!] = index + 1
    }
    prefixTailMaxLengths.set(pattern, table)
  }
  return table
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
  let maxLength = Math.min(pattern.length - 1, endIndex - startIndex)
  if (maxLength <= 0) {
    return undefined
  }
  const lastByte = value[endIndex - 1]!
  const maxMatchingLength = getPrefixTailMaxLengths(pattern)[lastByte]!
  if (maxMatchingLength === 0) {
    return undefined
  }
  if (maxMatchingLength < maxLength) {
    maxLength = maxMatchingLength
  }
  const firstByte = pattern[0]!
  for (
    let candidateStart = endIndex - maxLength;
    candidateStart < endIndex;
    candidateStart++
  ) {
    const length = endIndex - candidateStart
    if (
      pattern[length - 1] !== lastByte ||
      value[candidateStart] !== firstByte
    ) {
      continue
    }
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
