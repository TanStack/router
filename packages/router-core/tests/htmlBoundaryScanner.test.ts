import { describe, expect, test } from 'vitest'
import {
  HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
  HYDRATION_SCRIPT_BOUNDARY_ANCHOR_NEEDLE,
  HYDRATION_SCRIPT_BOUNDARY_BYTES,
  createHydrationScripts,
} from '../src/ssr/hydrationScripts'
import {
  DOCUMENT_CLOSE_ANCHOR_INDEX,
  DOCUMENT_CLOSE_ANCHOR_NEEDLE,
  DOCUMENT_CLOSE_BYTES,
  SCRIPT_CLOSE,
  advanceByteMatcher,
  advanceReactScriptScanner,
  createReactScriptScanner,
  encodeIntoBoundedChunk,
  findExactBytes,
  findReactSafePoint,
  getExactBytesPrefixAtEnd,
} from '../src/ssr/htmlBoundaryScanner'
import type { ByteMatcherState } from '../src/ssr/htmlBoundaryScanner'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const DOCUMENT_CLOSE = decoder.decode(DOCUMENT_CLOSE_BYTES)
const SCRIPT_CLOSE_BYTES = encoder.encode(SCRIPT_CLOSE)
const SCRIPT_CLOSE_ANCHOR_INDEX = SCRIPT_CLOSE.indexOf('c')
const HYDRATION_SCRIPT_BOUNDARY_SUFFIX = decoder.decode(
  HYDRATION_SCRIPT_BOUNDARY_BYTES,
)
const HYDRATION_SCRIPT_BOUNDARY_SOURCE = createHydrationScripts(
  undefined,
  [],
).takeInitialHydrationScriptTags()!.boundary!.children!

function chunksAtEverySplit(value: Uint8Array) {
  return Array.from({ length: value.length + 1 }, (_, split) => [
    value.subarray(0, split),
    value.subarray(split),
  ])
}

function matcherFor(pattern: Uint8Array, anchorIndex = 0): ByteMatcherState {
  return { pattern, anchorIndex, matched: 0 }
}

describe('SSR exact byte matcher', () => {
  test.each([
    [
      'router boundary',
      HYDRATION_SCRIPT_BOUNDARY_BYTES,
      HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
    ],
    ['script close', SCRIPT_CLOSE_BYTES, SCRIPT_CLOSE_ANCHOR_INDEX],
  ])('matches %s at every two-chunk split', (_, pattern, anchorIndex) => {
    for (const chunks of chunksAtEverySplit(pattern)) {
      const matcher = matcherFor(pattern, anchorIndex)
      let matches = 0
      for (const chunk of chunks) {
        if (advanceByteMatcher(matcher, chunk) !== undefined) {
          matches++
        }
      }
      expect(matches).toBe(1)
    }
  })

  test.each([
    [
      'router boundary',
      HYDRATION_SCRIPT_BOUNDARY_BYTES,
      HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
    ],
    ['script close', SCRIPT_CLOSE_BYTES, SCRIPT_CLOSE_ANCHOR_INDEX],
  ])('matches byte-at-a-time %s input', (_, pattern, anchorIndex) => {
    const matcher = matcherFor(pattern, anchorIndex)
    let matches = 0
    for (const byte of pattern) {
      if (advanceByteMatcher(matcher, Uint8Array.of(byte)) !== undefined) {
        matches++
      }
    }
    expect(matches).toBe(1)
  })

  test('returns the local end offset and keeps the unconsumed suffix', () => {
    const matcher = matcherFor(SCRIPT_CLOSE_BYTES)
    const prefix = encoder.encode('prefix')
    const suffix = encoder.encode('<next>')
    const value = new Uint8Array(
      prefix.length + SCRIPT_CLOSE_BYTES.length + suffix.length,
    )
    value.set(prefix)
    value.set(SCRIPT_CLOSE_BYTES, prefix.length)
    value.set(suffix, prefix.length + SCRIPT_CLOSE_BYTES.length)

    const end = advanceByteMatcher(matcher, value)
    expect(end).toBe(prefix.length + SCRIPT_CLOSE_BYTES.length)
    expect(new TextDecoder().decode(value.subarray(end))).toBe('<next>')
  })

  test('stops at the first complete match and respects endIndex', () => {
    const matcher = matcherFor(SCRIPT_CLOSE_BYTES, SCRIPT_CLOSE_ANCHOR_INDEX)
    const value = encoder.encode('</script><div></div></script><next>')

    const end = advanceByteMatcher(matcher, value, 0, value.length)
    expect(new TextDecoder().decode(value.subarray(0, end))).toBe('</script>')

    const bounded = encoder.encode('<div></script>')
    expect(
      advanceByteMatcher(matcher, bounded, 0, bounded.length - 1),
    ).toBeUndefined()
    expect(matcher.matched).toBe(SCRIPT_CLOSE_BYTES.length - 1)
  })

  test.each([
    [
      'router boundary',
      HYDRATION_SCRIPT_BOUNDARY_BYTES,
      HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
    ],
    ['script close', SCRIPT_CLOSE_BYTES, SCRIPT_CLOSE_ANCHOR_INDEX],
  ])('%s satisfies the matcher invariants', (_, pattern, anchorIndex) => {
    expect(pattern.length).toBeGreaterThan(0)
    expect(pattern.indexOf(pattern[0]!, 1)).toBe(-1)
    expect(anchorIndex).toBeGreaterThanOrEqual(0)
    expect(anchorIndex).toBeLessThan(pattern.length)
  })

  test.each(['one chunk', 'split after the old overlapping prefix'])(
    'ignores marker text without the fixed semicolon in %s',
    (shape) => {
      const markerAndClose = HYDRATION_SCRIPT_BOUNDARY_BYTES.subarray(1)
      const value = new Uint8Array(24 + markerAndClose.length - 1)
      value.set(markerAndClose.subarray(0, 24))
      value.set(markerAndClose.subarray(1), 24)
      const chunks =
        shape === 'one chunk'
          ? [value]
          : [value.subarray(0, 24), value.subarray(24)]
      const matcher = matcherFor(
        HYDRATION_SCRIPT_BOUNDARY_BYTES,
        HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
      )

      let consumed = 0
      let matchEnd: number | undefined
      for (const chunk of chunks) {
        const localEnd = advanceByteMatcher(matcher, chunk)
        if (localEnd !== undefined) {
          matchEnd = consumed + localEnd
        }
        consumed += chunk.length
      }

      expect(matchEnd).toBeUndefined()
    },
  )

  test.each(['one chunk', 'split before the valid boundary'])(
    'restarts at a valid boundary after a near match in %s',
    (shape) => {
      const nearMatch = HYDRATION_SCRIPT_BOUNDARY_BYTES.subarray(0, 12)
      const value = new Uint8Array(
        nearMatch.length + HYDRATION_SCRIPT_BOUNDARY_BYTES.length,
      )
      value.set(nearMatch)
      value.set(HYDRATION_SCRIPT_BOUNDARY_BYTES, nearMatch.length)
      const chunks =
        shape === 'one chunk'
          ? [value]
          : [
              value.subarray(0, nearMatch.length),
              value.subarray(nearMatch.length),
            ]
      const matcher = matcherFor(
        HYDRATION_SCRIPT_BOUNDARY_BYTES,
        HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
      )

      let consumed = 0
      let matchEnd: number | undefined
      for (const chunk of chunks) {
        const localEnd = advanceByteMatcher(matcher, chunk)
        if (localEnd !== undefined) {
          matchEnd = consumed + localEnd
        }
        consumed += chunk.length
      }

      expect(matchEnd).toBe(value.length)
    },
  )

  test('reset drops an incomplete match', () => {
    const matcher = matcherFor(SCRIPT_CLOSE_BYTES)
    expect(
      advanceByteMatcher(matcher, SCRIPT_CLOSE_BYTES.subarray(0, 5)),
    ).toBeUndefined()
    matcher.matched = 0
    expect(
      advanceByteMatcher(matcher, SCRIPT_CLOSE_BYTES.subarray(5)),
    ).toBeUndefined()
  })
})

describe('React safe points', () => {
  const longText = 'x'.repeat(200)

  // Shortened React output, with `^` at each safe point.
  test.each([
    ['a revealed boundary', '<p>a</p><script>$RC("B:0","S:0")</script>^'],
    [
      'the first patch with its runtime',
      '<p>a</p><script>$RC=function(b,c){for(;b<c.length;)b++};$RC("B:0","S:0")</script>^',
    ],
    [
      'a segment and a boundary with styles',
      '<p>a</p><script>$RS("S:1","P:1")</script>^<p>b</p><script nonce="n">$RR("B:0","S:0",[["/a.css"]])</script>^',
    ],
    [
      'an error with markup in its message',
      '<script>$RX("B:0","","\\u003c/script>\\u003cFoo/>")</script>^<p>a</p>',
    ],
    [
      'the end of a shell',
      '<p>a</p><script id="_R_">requestAnimationFrame(function(){$RT=performance.now()});</script>^<script>addEventListener("submit",replay)</script>^',
    ],
    [
      'scripts that start at a safe point',
      `<script src="/a.js" async=""></script>^<script>app("${longText}")</script>^<p>a</p><script>app()</script>`,
    ],
    [
      'void elements that start at a safe point',
      '<link rel="preload" href="/a.js" as="script"/>^<script src="/a.js" async=""></script>^<p>a<br/></p><script>app()</script>',
    ],
    [
      'no app script in inert content',
      '<template><script>app()</script></template><noscript><script src="/a.js"></script></noscript><!--<script>app()</script>-->',
    ],
    [
      'no app script that resembles one of React',
      `<p>$RC(</p><script>app("$RC","$R","${longText}")</script><script>if(a<b)$R=(a)</script><script>app("$R</sC(")</script>`,
    ],
  ])('finds %s, however the input is split', (_, marked) => {
    const html = marked.replaceAll('^', '')
    const expected = marked
      .split('^')
      .slice(0, -1)
      .map((_part, index, parts) => parts.slice(0, index + 1).join('').length)
    const bytes = encoder.encode(html)
    const everySplit = [
      ...chunksAtEverySplit(bytes),
      Array.from(bytes, (_byte, index) => bytes.subarray(index, index + 1)),
    ]

    for (const chunks of everySplit) {
      const ready = createReactScriptScanner()
      const waiting = createReactScriptScanner()
      const found: Array<number> = []
      let chunkStart = 0
      for (const chunk of chunks) {
        if (!chunk.length) {
          continue
        }
        let index = 0
        while (index < chunk.length) {
          const end = findReactSafePoint(ready, chunk, index, chunk.length)
          if (end === undefined) {
            break
          }
          found.push(chunkStart + end)
          index = end
        }
        chunkStart += chunk.length
        expect(advanceReactScriptScanner(waiting, chunk, 0, chunk.length)).toBe(
          expected.includes(chunkStart),
        )
      }
      expect(found).toEqual(expected)
    }
  })
})

describe('SSR exact byte helpers', () => {
  test('scanner boundary is the exact end of the emitted script', () => {
    expect(HYDRATION_SCRIPT_BOUNDARY_SUFFIX.endsWith(SCRIPT_CLOSE)).toBe(true)
    expect(
      HYDRATION_SCRIPT_BOUNDARY_SOURCE.endsWith(
        HYDRATION_SCRIPT_BOUNDARY_SUFFIX.slice(0, -SCRIPT_CLOSE.length),
      ),
    ).toBe(true)
    expect(HYDRATION_SCRIPT_BOUNDARY_BYTES).toEqual(
      encoder.encode(HYDRATION_SCRIPT_BOUNDARY_SUFFIX),
    )
  })

  test('anchors document-close scans on a short uncommon needle', () => {
    expect(DOCUMENT_CLOSE_ANCHOR_INDEX).toBe(DOCUMENT_CLOSE.indexOf('m'))
    expect(decoder.decode(DOCUMENT_CLOSE_ANCHOR_NEEDLE)).toBe('ml>')
    expect(decoder.decode(HYDRATION_SCRIPT_BOUNDARY_ANCHOR_NEEDLE)).toBe('*/<')
  })

  test('finds a complete sequence without decoding or copying', () => {
    const prefix = encoder.encode('abc')
    const value = new Uint8Array(
      prefix.length + DOCUMENT_CLOSE_BYTES.length + 1,
    )
    value.set(prefix)
    value.set(DOCUMENT_CLOSE_BYTES, prefix.length)
    value[value.length - 1] = 120

    expect(findExactBytes(value, DOCUMENT_CLOSE_BYTES)).toBe(prefix.length)
    expect(findExactBytes(value, DOCUMENT_CLOSE_BYTES, prefix.length + 1)).toBe(
      -1,
    )

    // Exercise the native Buffer-accelerated path (>= 128 bytes) including
    // false anchor matches (<xml>) past DOCUMENT_CLOSE_ANCHOR_INDEX, non-zero
    // byteOffset subarrays, and explicit endIndex bounds.
    const large = encoder.encode(
      'HEADER' +
        '<div class="body">ordinary</div>' +
        '<xml>' +
        '<div class="body">ordinary</div>'.repeat(7) +
        DOCUMENT_CLOSE +
        'TAIL',
    )
    const view = large.subarray(6)
    const expectedIndex = view.length - DOCUMENT_CLOSE_BYTES.length - 4
    const falseAnchorIndex = decoder
      .decode(view)
      .indexOf('ml>', DOCUMENT_CLOSE_ANCHOR_INDEX)
    expect(falseAnchorIndex).toBeGreaterThanOrEqual(DOCUMENT_CLOSE_ANCHOR_INDEX)
    expect(falseAnchorIndex).toBeLessThan(expectedIndex)
    expect(
      findExactBytes(
        view,
        DOCUMENT_CLOSE_BYTES,
        0,
        DOCUMENT_CLOSE_ANCHOR_INDEX,
        view.length,
        DOCUMENT_CLOSE_ANCHOR_NEEDLE,
      ),
    ).toBe(expectedIndex)
    expect(
      findExactBytes(
        view,
        DOCUMENT_CLOSE_BYTES,
        0,
        DOCUMENT_CLOSE_ANCHOR_INDEX,
        expectedIndex + DOCUMENT_CLOSE_BYTES.length - 1,
        DOCUMENT_CLOSE_ANCHOR_NEEDLE,
      ),
    ).toBe(-1)
  })

  test('encodeIntoBoundedChunk keeps surrogate pairs intact across chunk boundaries', () => {
    // 7 ASCII bytes + 4-byte emoji (2 UTF-16 code units) with 8-byte output buffer:
    // sliceEnd falls right between the high and low surrogates at offset 8.
    const source = '1234567😀end'
    const output = new Uint8Array(8)
    const first = encodeIntoBoundedChunk(source, 0, output)
    expect(first).toEqual({ read: 7, written: 7 })
    expect(decoder.decode(output.subarray(0, first.written))).toBe('1234567')

    const second = encodeIntoBoundedChunk(source, first.read, output)
    expect(second).toEqual({ read: 5, written: 7 })
    expect(decoder.decode(output.subarray(0, second.written))).toBe('😀end')
  })

  test('reports every incomplete document-close suffix', () => {
    for (let length = 1; length < DOCUMENT_CLOSE_BYTES.length; length++) {
      const prefix = encoder.encode('application')
      const value = new Uint8Array(prefix.length + length)
      value.set(prefix)
      value.set(DOCUMENT_CLOSE_BYTES.subarray(0, length), prefix.length)

      expect(getExactBytesPrefixAtEnd(value, DOCUMENT_CLOSE_BYTES)).toBe(
        prefix.length,
      )
    }
  })

  test('uses the longest suffix when the pattern prefix overlaps', () => {
    const pattern = encoder.encode('abab')
    const value = encoder.encode('xxaba')
    expect(getExactBytesPrefixAtEnd(value, pattern)).toBe(2)
  })

  test('returns no suffix for a final mismatch', () => {
    expect(
      getExactBytesPrefixAtEnd(
        encoder.encode('application'),
        SCRIPT_CLOSE_BYTES,
      ),
    ).toBeUndefined()
  })

  test('getExactBytesPrefixAtEnd handles every prefix length, repeated bytes, non-matching tails, and custom bounds', () => {
    // Every proper prefix (1..pattern.length - 1) of the 34-byte router boundary
    for (
      let length = 1;
      length < HYDRATION_SCRIPT_BOUNDARY_BYTES.length;
      length++
    ) {
      const prefix = encoder.encode('<div>content</div>')
      const value = new Uint8Array(prefix.length + length)
      value.set(prefix)
      value.set(
        HYDRATION_SCRIPT_BOUNDARY_BYTES.subarray(0, length),
        prefix.length,
      )
      expect(
        getExactBytesPrefixAtEnd(value, HYDRATION_SCRIPT_BOUNDARY_BYTES),
      ).toBe(prefix.length)
    }

    // Trailing byte '>' appears only as the final byte of the boundary (not in
    // any proper prefix) and non-ASCII bytes are rejected immediately.
    expect(
      getExactBytesPrefixAtEnd(
        encoder.encode('<div>html</div>'),
        HYDRATION_SCRIPT_BOUNDARY_BYTES,
      ),
    ).toBeUndefined()
    expect(
      getExactBytesPrefixAtEnd(
        encoder.encode('<div>emoji😀'),
        HYDRATION_SCRIPT_BOUNDARY_BYTES,
      ),
    ).toBeUndefined()

    // Repeated bytes inside the pattern still match shorter prefixes when a
    // longer candidate with the same last byte fails.
    const repeated = encoder.encode('abacabad')
    expect(
      getExactBytesPrefixAtEnd(encoder.encode('xxabacaba'), repeated),
    ).toBe(2)
    expect(getExactBytesPrefixAtEnd(encoder.encode('xxzzaba'), repeated)).toBe(
      4,
    )
    expect(getExactBytesPrefixAtEnd(encoder.encode('xxzzzza'), repeated)).toBe(
      6,
    )
    expect(getExactBytesPrefixAtEnd(encoder.encode('xxzzzzb'), repeated)).toBe(
      undefined,
    )

    // Explicit startIndex and endIndex clamp candidate search cleanly.
    const bounded = encoder.encode('xxabacabaZZ')
    expect(getExactBytesPrefixAtEnd(bounded, repeated, 0, 9)).toBe(2)
    expect(getExactBytesPrefixAtEnd(bounded, repeated, 3, 9)).toBe(6)
    expect(getExactBytesPrefixAtEnd(bounded, repeated, 9, 9)).toBeUndefined()
    expect(
      getExactBytesPrefixAtEnd(encoder.encode('a'), encoder.encode('a')),
    ).toBeUndefined()
  })
})
