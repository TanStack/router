import { describe, expect, it } from 'vitest'
import { nullReplaceEqualDeep, replaceEqualDeep } from '../src/utils'

// A pinned copy of replaceEqualDeep as of 3be9ae0c1a. Randomized inputs are
// compared against it so optimizations keep every observable result: values,
// key order, prototypes, and which subtrees keep the identity of `prev`.
function referenceIsPlainObject(o: unknown): boolean {
  if (!o || typeof o !== 'object') {
    return false
  }
  return (Object.getPrototypeOf(o)?.constructor ?? Object) === Object
}

function reference(
  prev: any,
  next: any,
  _nullProto?: boolean,
  _depth = 0,
): any {
  if (prev === next) {
    return prev
  }
  if (_depth++ > 500) {
    return next
  }
  const array = Array.isArray(prev) && Array.isArray(next)
  if (
    !array &&
    !(referenceIsPlainObject(prev) && referenceIsPlainObject(next))
  ) {
    return next
  }
  const prevKeys: Array<any> = Object.keys(prev)
  const previousCount = prevKeys.length
  const nextKeys: Array<any> = Object.keys(next)
  const length = nextKeys.length
  if (
    array
      ? previousCount !== prev.length ||
        length !== next.length ||
        (previousCount &&
          prevKeys[previousCount - 1] !== `${previousCount - 1}`) ||
        (length && nextKeys[length - 1] !== `${length - 1}`)
      : previousCount !== Object.getOwnPropertyNames(prev).length ||
        length !== Object.getOwnPropertyNames(next).length ||
        Object.getOwnPropertySymbols(next).length
  ) {
    return next
  }
  let i = 0
  let child: any
  let previous: any
  let key: any
  if (array) {
    for (; i < length; i++) {
      key = i
      previous = prev[key]
      child = next[key]
      child =
        previous === child
          ? previous
          : typeof previous === 'object'
            ? reference(previous, child, _nullProto, _depth)
            : child
      if (child !== previous) {
        break
      }
    }
    if (i === length && previousCount === length) {
      return prev
    }
  } else {
    let equal = previousCount === length
    let unchanged = true
    for (; i < length; i++) {
      key = nextKeys[i]!
      previous = prev[key]
      const incoming = next[key]
      child =
        previous === incoming
          ? previous
          : typeof previous === 'object'
            ? reference(previous, incoming, _nullProto, _depth)
            : incoming
      equal &&=
        child === previous &&
        (prevKeys[i] === key || Object.prototype.hasOwnProperty.call(prev, key))
      unchanged &&= Object.is(child, incoming)
      prevKeys[i] = child
    }
    if (equal) {
      return Object.getOwnPropertySymbols(prev).length ? next : prev
    }
    if (unchanged) {
      return next
    }
  }
  const copy: any = array
    ? nextKeys.fill(0)
    : _nullProto
      ? Object.create(null)
      : {}
  for (let j = 0; j < length; j++) {
    key = array ? j : nextKeys[j]!
    if (array) {
      previous = prev[key]
      if (j > i) {
        child = next[key]
        child =
          previous === child
            ? previous
            : typeof previous === 'object'
              ? reference(previous, child, _nullProto, _depth)
              : child
      }
      copy[key] = j < i ? previous : child
    } else {
      copy[key] = prevKeys[j]
    }
  }
  return copy
}

// Deterministic PRNG (mulberry32) so failures reproduce from the seed.
function createRandom(seed: number) {
  let state = seed >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (max: number) => Math.floor(random() * max)
  const pick = <T>(items: ReadonlyArray<T>): T => items[int(items.length)]!
  return { random, int, pick }
}

type Random = ReturnType<typeof createRandom>

const symbolKey = Symbol('key')
class Instance {
  value = 1
}
const sharedFunction = () => 1
const sharedDate = new Date(0)
const primitives: ReadonlyArray<unknown> = [
  0,
  -0,
  1,
  2,
  0.5,
  2 ** 40,
  NaN,
  Infinity,
  '',
  'a',
  'b',
  'constructor',
  true,
  false,
  null,
  undefined,
  10n,
]
const keyPool = [
  'a',
  'b',
  'c',
  'd',
  'page',
  'sort',
  'constructor',
  'toString',
  'hasOwnProperty',
  '0',
  '1',
  '10',
  'key with space',
]

function generate(r: Random, depth: number): unknown {
  const roll = r.random()
  if (depth > 3 || roll < 0.4) {
    return r.pick(primitives)
  }
  if (roll < 0.62) {
    return generateObject(r, depth, r.random() < 0.3)
  }
  if (roll < 0.84) {
    return Array.from({ length: r.int(6) }, () => generate(r, depth + 1))
  }
  return generateExotic(r, depth)
}

function generateObject(r: Random, depth: number, nullProto: boolean) {
  const object: Record<string, unknown> = nullProto ? Object.create(null) : {}
  const count = r.int(6)
  for (let index = 0; index < count; index++) {
    object[r.pick(keyPool)] = generate(r, depth + 1)
  }
  return object
}

function generateExotic(r: Random, depth: number): unknown {
  switch (r.int(9)) {
    case 0:
      return r.random() < 0.5 ? sharedDate : new Date(r.int(3))
    case 1:
      return new Instance()
    case 2:
      return sharedFunction
    case 3: {
      const sparse: Array<unknown> = []
      sparse[r.int(3) + 1] = generate(r, depth + 1)
      return sparse
    }
    case 4: {
      const withExtra: any = [generate(r, depth + 1)]
      withExtra.extra = 1
      return withExtra
    }
    case 5: {
      const object: any = generateObject(r, depth, false)
      object[symbolKey] = r.pick(primitives)
      return object
    }
    case 6: {
      const object = generateObject(r, depth, false)
      Object.defineProperty(object, 'hidden', { value: 1, enumerable: false })
      return object
    }
    case 7:
      return new Map([[1, 2]])
    default:
      return Object.freeze(generateObject(r, depth, r.random() < 0.5))
  }
}

// Structural copy that keeps exotic values by reference and preserves the
// shape of plain containers (prototype, holes, extra keys, symbols).
function clone(value: any): any {
  if (Array.isArray(value)) {
    const copy: any = []
    copy.length = value.length
    for (const key of Object.keys(value)) {
      copy[key] = clone((value as any)[key])
    }
    return copy
  }
  if (referenceIsPlainObject(value)) {
    const copy: any = Object.create(Object.getPrototypeOf(value))
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!
      Object.defineProperty(copy, key, {
        ...descriptor,
        value: clone(value[key]),
      })
    }
    return Object.isFrozen(value) ? Object.freeze(copy) : copy
  }
  return value
}

// Derive `next` from `prev` the way callers do: mostly shared or rebuilt
// children with a few local edits.
function mutate(r: Random, value: any, depth: number): any {
  const roll = r.random()
  if (roll < 0.25) {
    return value
  }
  if (roll < 0.4) {
    return clone(value)
  }
  if (roll < 0.48 || depth > 4) {
    return generate(r, depth)
  }
  if (Array.isArray(value) && Object.keys(value).length === value.length) {
    const copy = value.map((item) => mutate(r, item, depth + 1))
    const edit = r.int(5)
    if (edit === 0) {
      copy.push(generate(r, depth + 1))
    } else if (edit === 1) {
      copy.pop()
    } else if (edit === 2 && copy.length) {
      copy.splice(r.int(copy.length), 1)
    } else if (edit === 3) {
      copy.push(undefined)
    }
    return copy
  }
  if (referenceIsPlainObject(value) && !Object.isFrozen(value)) {
    const keys = Object.keys(value)
    if (r.random() < 0.15) {
      keys.reverse()
    }
    const prototypeRoll = r.random()
    const copy: any =
      prototypeRoll < 0.15
        ? {}
        : prototypeRoll < 0.3
          ? Object.create(null)
          : Object.create(Object.getPrototypeOf(value))
    for (const key of keys) {
      if (r.random() < 0.1) {
        continue
      }
      copy[key] = mutate(r, value[key], depth + 1)
    }
    if (r.random() < 0.25) {
      copy[r.pick(keyPool)] = generate(r, depth + 1)
    }
    return copy
  }
  return generate(r, depth)
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function strictlyEqual(a: any, b: any): boolean {
  if (Object.is(a, b)) {
    return true
  }
  if (!isObject(a) || !isObject(b)) {
    return false
  }
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) {
    return false
  }
  if (!(Array.isArray(a) || referenceIsPlainObject(a))) {
    return false
  }
  const keys = Reflect.ownKeys(a)
  const otherKeys = Reflect.ownKeys(b)
  return (
    keys.length === otherKeys.length &&
    keys.every(
      (key, index) =>
        key === otherKeys[index] &&
        strictlyEqual((a as any)[key], (b as any)[key]),
    )
  )
}

// Compare a candidate result with the reference result at one path.
function compare(
  candidate: any,
  expected: any,
  prev: any,
  path: string,
  failures: Array<string>,
) {
  if (!isObject(expected)) {
    if (!Object.is(candidate, expected)) {
      failures.push(`${path}: expected primitive ${String(expected)}`)
    }
    return
  }
  if (isObject(prev) && expected === prev) {
    if (candidate !== prev) {
      failures.push(`${path}: expected prev identity`)
    }
    return
  }
  if (isObject(prev) && candidate === prev) {
    if (!strictlyEqual(prev, expected)) {
      failures.push(`${path}: shared prev for a different value`)
    }
    return
  }
  const plain = Array.isArray(expected) || referenceIsPlainObject(expected)
  if (!plain || candidate === expected) {
    if (candidate !== expected) {
      failures.push(`${path}: expected the same opaque value`)
    }
    return
  }
  if (!isObject(candidate)) {
    failures.push(`${path}: expected an object`)
    return
  }
  if (Array.isArray(candidate) !== Array.isArray(expected)) {
    failures.push(`${path}: array mismatch`)
    return
  }
  if (Object.getPrototypeOf(candidate) !== Object.getPrototypeOf(expected)) {
    failures.push(`${path}: prototype mismatch`)
    return
  }
  const candidateKeys = Reflect.ownKeys(candidate)
  const expectedKeys = Reflect.ownKeys(expected)
  if (
    candidateKeys.length !== expectedKeys.length ||
    candidateKeys.some((key, index) => key !== expectedKeys[index])
  ) {
    failures.push(
      `${path}: keys ${String(candidateKeys)} !== ${String(expectedKeys)}`,
    )
    return
  }
  for (const key of expectedKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(candidate, key)!
    const expectedDescriptor = Object.getOwnPropertyDescriptor(expected, key)!
    if (
      descriptor.enumerable !== expectedDescriptor.enumerable ||
      'get' in descriptor
    ) {
      failures.push(`${path}.${String(key)}: descriptor mismatch`)
      continue
    }
    compare(
      (candidate as any)[key],
      (expected as any)[key],
      isObject(prev) ? (prev as any)[key] : undefined,
      `${path}.${String(key)}`,
      failures,
    )
  }
}

function deepFreeze(value: any, seen = new Set<object>()) {
  if (!isObject(value) || seen.has(value)) {
    return value
  }
  seen.add(value)
  if (Array.isArray(value) || referenceIsPlainObject(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as any)[key], seen)
    }
    Object.freeze(value)
  }
  return value
}

function check(prev: unknown, next: unknown, nullProto: boolean) {
  const expected = reference(prev, next, nullProto)
  const candidate = nullProto
    ? nullReplaceEqualDeep(prev, next)
    : replaceEqualDeep(prev, next)
  const failures: Array<string> = []
  compare(candidate, expected, prev, '$', failures)
  return failures
}

describe('replaceEqualDeep differential', () => {
  it.each([false, true])(
    'matches the pinned reference on random inputs (nullProto=%s)',
    (nullProto) => {
      for (let seed = 1; seed <= 4000; seed++) {
        const r = createRandom(seed * 2 + (nullProto ? 1 : 0))
        const prev = generate(r, 0)
        const next = mutate(r, prev, 0)
        if (r.random() < 0.5) {
          deepFreeze(prev)
          deepFreeze(next)
        }
        const failures = check(prev, next, nullProto)
        if (failures.length) {
          throw new Error(
            `seed ${seed} (nullProto=${nullProto}): ${failures.join('; ')}`,
          )
        }
      }
    },
  )

  it.each([false, true])(
    'matches the pinned reference when next is reused as prev (nullProto=%s)',
    (nullProto) => {
      for (let seed = 1; seed <= 1000; seed++) {
        const r = createRandom(seed + 100_000)
        const first = generate(r, 0)
        const second = mutate(r, first, 0)
        const third = mutate(r, second, 0)
        const settled = nullProto
          ? nullReplaceEqualDeep(first, second)
          : replaceEqualDeep(first, second)
        const failures = check(settled, third, nullProto)
        if (failures.length) {
          throw new Error(`seed ${seed}: ${failures.join('; ')}`)
        }
      }
    },
  )

  it.each([false, true])(
    'matches the pinned reference on deep and wide inputs (nullProto=%s)',
    (nullProto) => {
      const r = createRandom(7)
      let deepPrev: any = { leaf: 1 }
      let deepNext: any = { leaf: 2 }
      for (let depth = 0; depth < 700; depth++) {
        const shared = generate(r, 2)
        deepPrev = depth % 2 ? [deepPrev, shared] : { child: deepPrev, shared }
        deepNext =
          depth % 2 ? [deepNext, clone(shared)] : { child: deepNext, shared }
      }
      expect(check(deepPrev, deepNext, nullProto)).toEqual([])

      const wide = Object.fromEntries(
        Array.from({ length: 300 }, (_, index) => [`k${index}`, { index }]),
      )
      const wideNext = Object.fromEntries(
        Object.entries(wide).map(([key, value], index) => [
          key,
          index % 97 === 0 ? { index: -index } : { ...value },
        ]),
      )
      expect(check(wide, wideNext, nullProto)).toEqual([])

      const long = Array.from({ length: 2000 }, (_, index) =>
        index % 3 ? index : { index },
      )
      const longNext = long.map((item, index) =>
        index === 1500 ? -1 : isObject(item) ? { ...item } : item,
      )
      expect(check(long, longNext, nullProto)).toEqual([])
      expect(check(long, longNext.slice(0, 1000), nullProto)).toEqual([])
      expect(check(longNext.slice(0, 1000), long, nullProto)).toEqual([])
    },
  )
})
