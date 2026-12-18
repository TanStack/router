import { isServer } from '@tanstack/router-core/isServer'

// `RouterCore`'s client constructor assigns `self.__TSR_ROUTER__ = this`
// when `isServer === false`. Provide `globalThis.self` in pure Node.
if (typeof globalThis.self === 'undefined') {
  Object.defineProperty(globalThis, 'self', {
    value: globalThis,
    configurable: true,
    writable: true,
  })
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
if (isServer !== false) {
  throw new Error(
    `@benchmarks/router-core expected client resolution (isServer === false), got ${String(isServer)}`,
  )
}

if (process.env.NODE_ENV !== 'production') {
  throw new Error(
    `@benchmarks/router-core expected NODE_ENV=production, got ${String(process.env.NODE_ENV)}`,
  )
}
