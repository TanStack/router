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
// path, and 'm' ('ml>') occurs far less often in HTML markup than '<', 'y', or
// 'p'.
export const DOCUMENT_CLOSE_ANCHOR_INDEX = DOCUMENT_CLOSE.indexOf('m')

export const DOCUMENT_CLOSE_BYTES = textEncoder.encode(DOCUMENT_CLOSE)
export const DOCUMENT_CLOSE_ANCHOR_NEEDLE: Uint8Array = Buffer.from(
  DOCUMENT_CLOSE.slice(DOCUMENT_CLOSE_ANCHOR_INDEX),
)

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

const LESS_THAN = 0x3c
const GREATER_THAN = 0x3e
const SLASH = 0x2f
const DOLLAR = 0x24
const LESS_THAN_BYTES = textEncoder.encode('<')
const REACT_GLOBAL_BYTES = textEncoder.encode('$R')
// No other HTML element starts with `sc`.
const SCRIPT_TAGS_BYTES = textEncoder.encode(SCRIPT_CLOSE + '<sc')
// Below this, a look-back or a native call costs more than it saves.
const SHORT_SCAN_BYTES = 24
const MAX_REACT_SCRIPT_CHUNK_BYTES = 4096

/**
 * Finds the script ends in React's output where a router script can follow.
 *
 * The `</script>` of an app does not qualify: it can be inside `<template>`,
 * `<noscript>` or raw text, where a router script never runs. Safe are only:
 *
 * - Scripts that React writes itself. After their last `<` they set or call a
 *   global of React's runtime, such as `$RT=` or `$RC("B:0","S:0")`. React
 *   escapes every `<` in the arguments.
 * - Scripts without `<` in their text that start at a safe point, also behind
 *   void elements. Nothing that opened after the safe point can contain them.
 *
 * A form that is not recognized only delays router scripts to the next safe
 * point. The state is one number, so input chunks can end at any byte.
 */
export type ReactScriptScanner = {
  /** What the scanned bytes end with. 0 is nothing that matters. */
  tail: number
}

// 1 to 3 count the bytes of `$R?(`. From here to IN_SAFE_TAG, `tail` counts the
// bytes of `</script><sc`.
const IN_SAFE_SCRIPT = 4
const AT_SAFE_POINT = IN_SAFE_SCRIPT + SCRIPT_CLOSE.length
// Another tag that starts at a safe point.
const IN_SAFE_TAG = IN_SAFE_SCRIPT + SCRIPT_TAGS_BYTES.length
const IN_SAFE_TAG_AFTER_SLASH = IN_SAFE_TAG + 1

/** Scan from a safe point, such as the end of the router's boundary script. */
export function createReactScriptScanner(): ReactScriptScanner {
  return { tail: AT_SAFE_POINT }
}

/** Return `tail` after a byte that does not continue `</script><sc`. */
function getNextTail(tail: number, byte: number) {
  if (byte === DOLLAR) {
    return 1
  }
  if (tail > AT_SAFE_POINT) {
    if (byte === GREATER_THAN) {
      // React ends only void elements with `/>`.
      return tail === IN_SAFE_TAG_AFTER_SLASH ? AT_SAFE_POINT : 0
    }
    return byte === SLASH ? IN_SAFE_TAG_AFTER_SLASH : IN_SAFE_TAG
  }
  return (tail === 1 && byte === 0x52) /* R */ ||
    (tail === 2 && byte >= 0x41 && byte <= 0x5a) /* A-Z */ ||
    (tail === 3 && (byte === 0x28 || byte === 0x3d)) /* ( or = */
    ? tail + 1
    : 0
}

/** Return the offset after the first safe point, or `undefined` without one. */
export function findReactSafePoint(
  scanner: ReactScriptScanner,
  value: Uint8Array,
  startIndex: number,
  endIndex: number,
) {
  let tail = scanner.tail
  let index = startIndex
  while (index < endIndex) {
    if (tail === 0 || tail === IN_SAFE_SCRIPT) {
      // Only the start of the needle can change these two.
      const needle = tail ? LESS_THAN_BYTES : REACT_GLOBAL_BYTES
      index = skipTo(value, needle, index, endIndex)
      if (index === endIndex) {
        break
      }
    }
    const byte = value[index]!
    index++
    if (
      tail >= IN_SAFE_SCRIPT &&
      byte === SCRIPT_TAGS_BYTES[tail - IN_SAFE_SCRIPT]
    ) {
      tail++
      if (tail === IN_SAFE_TAG) {
        tail = IN_SAFE_SCRIPT
      }
    } else {
      tail = getNextTail(tail, byte)
    }
    if (tail === AT_SAFE_POINT) {
      scanner.tail = tail
      return index
    }
  }
  scanner.tail = tail
  return undefined
}

/** Find `needle`, or its first byte at the end. Return `endIndex` without one. */
function skipTo(
  value: Uint8Array,
  needle: Uint8Array,
  startIndex: number,
  endIndex: number,
) {
  // Without this loop, a text with many matches would need a native call for each.
  const nativeStart = Math.min(startIndex + SHORT_SCAN_BYTES, endIndex)
  const firstByte = needle[0]
  let index = startIndex
  while (index < nativeStart && value[index] !== firstByte) {
    index++
  }
  if (index < nativeStart || index === endIndex) {
    return index
  }
  index = findExactBytes(value, needle, index, 0, endIndex)
  if (index >= 0) {
    return index
  }
  return value[endIndex - 1] === firstByte ? endIndex - 1 : endIndex
}

/**
 * Advance to `endIndex`, and return whether it is a safe point. Reads only the
 * end of a typical chunk: what comes before a complete `$R?(`, or before a tag
 * that is no script and no void element, does not matter after it.
 */
export function advanceReactScriptScanner(
  scanner: ReactScriptScanner,
  value: Uint8Array,
  startIndex: number,
  endIndex: number,
) {
  const length = endIndex - startIndex
  let scanStart: number | undefined = startIndex
  if (length > MAX_REACT_SCRIPT_CHUNK_BYTES) {
    // React writes its own scripts in chunks of up to 4 KiB, so a longer chunk is
    // one text of the app.
    if (!scanner.tail) {
      scanStart = endIndex - MAX_REACT_SCRIPT_CHUNK_BYTES
    }
  } else if (length > SHORT_SCAN_BYTES) {
    const lookBackEnd =
      length > MIN_BUFFER_SCAN_BYTES
        ? endIndex - MIN_BUFFER_SCAN_BYTES
        : startIndex
    let nextTag = endIndex
    let tagEnd = 0
    // Calls in this loop would make each byte much more expensive.
    for (let index = endIndex - 1; index >= lookBackEnd; index--) {
      const byte = value[index]
      if (byte === GREATER_THAN) {
        tagEnd = index
      } else if (byte === LESS_THAN) {
        if (tagEnd && value[tagEnd - 1] !== SLASH) {
          const name = value[index + 1] === SLASH ? index + 2 : index + 1
          if (
            value[name] !== 0x73 /* s */ ||
            value[name + 1] !== 0x63 /* c */
          ) {
            // Only a split `$R?(` at the end can matter now.
            scanner.tail = 0
            scanStart = endIndex - tagEnd > 3 ? endIndex - 3 : tagEnd + 1
            break
          }
        }
        nextTag = index
      } else if (
        byte === DOLLAR &&
        index + 3 < endIndex &&
        value[index + 1] === 0x52 /* R */ &&
        value[index + 2]! >= 0x41 /* A */ &&
        value[index + 2]! <= 0x5a /* Z */ &&
        (value[index + 3] === 0x28 /* ( */ || value[index + 3] === 0x3d) /* = */
      ) {
        scanner.tail = IN_SAFE_SCRIPT
        scanStart = nextTag
        break
      }
    }
  }
  while (scanStart !== undefined && scanStart < endIndex) {
    scanStart = findReactSafePoint(scanner, value, scanStart, endIndex)
  }
  return scanner.tail === AT_SAFE_POINT
}
