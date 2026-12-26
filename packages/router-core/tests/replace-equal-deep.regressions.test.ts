import { describe, expect, it } from 'vitest'
import { nullReplaceEqualDeep, replaceEqualDeep } from '../src/utils'

describe.each([
  ['replaceEqualDeep', replaceEqualDeep],
  ['nullReplaceEqualDeep', nullReplaceEqualDeep],
])('%s changed primitive arrays', (_name, replace) => {
  it('drops symbol metadata such as a custom iterator', () => {
    const next = Object.defineProperty([2], Symbol.iterator, {
      value: function* () {
        yield 42
      },
    })
    const result = replace([1], next)
    expect([...result]).toEqual([2])
    expect(Object.getOwnPropertySymbols(result)).toEqual([])
  })

  it('drops non-enumerable metadata', () => {
    const next = Object.defineProperty([1, 3], 'meta', { value: 'x' })
    const result = replace([1, 2], next)
    expect(result).toEqual([1, 3])
    expect(Object.getOwnPropertyNames(result)).toEqual(['0', '1', 'length'])
  })

  it('copies an array subclass into an ordinary array', () => {
    class SubArray extends Array<number> {}
    const next = SubArray.from([1, 3])
    const result = replace([1, 2], next)
    expect(Array.from(result)).toEqual([1, 3])
    expect(Object.getPrototypeOf(result)).toBe(Array.prototype)
  })
})

describe('replaceEqualDeep opaque containers', () => {
  // Recursing before the container is known to be shareable takes exponential
  // time on shared or cyclic graphs, so children must not be read at all.
  it('does not visit the children of an object with symbol keys', () => {
    let reads = 0
    const child = {
      get value() {
        reads++
        return 1
      },
    }
    const next = { child, [Symbol('opaque')]: true }
    expect(replaceEqualDeep({ child: { value: 1 } }, next)).toBe(next)
    expect(reads).toBe(0)
  })

  it('does not visit the children of an array with extra keys', () => {
    let reads = 0
    const child = {
      get value() {
        reads++
        return 1
      },
    }
    const next = Object.assign([child], { extra: true })
    expect(replaceEqualDeep([{ value: 1 }], next)).toBe(next)
    expect(reads).toBe(0)
  })
})
