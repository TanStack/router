import { describe, expect, test, vi } from 'vitest'
import { createControlledPromise, lazyFn } from '../src'

describe('lazyFn', () => {
  test('imports the module once and invokes the resolved export synchronously on subsequent calls', async () => {
    const events: Array<string> = []
    const loader = vi.fn((value: number) => {
      events.push(`loader:${value}`)
      return value * 2
    })
    const importer = vi.fn(async () => ({ loader }))

    const wrapped = lazyFn(importer, 'loader')

    expect(await wrapped(2)).toBe(4)
    expect(importer).toHaveBeenCalledTimes(1)

    events.length = 0
    const pending = wrapped(5)
    events.push('after-call')

    expect(await pending).toBe(10)
    expect(importer).toHaveBeenCalledTimes(1)
    expect(events).toEqual(['loader:5', 'after-call'])
  })

  test('shares a single in-flight import across concurrent calls', async () => {
    const deferred = createControlledPromise<{
      default: (name: string) => string
    }>()
    const fn = vi.fn((name: string) => `hello ${name}`)
    const importer = vi.fn(() => deferred)

    const wrapped = lazyFn(importer)

    const first = wrapped('a')
    const second = wrapped('b')
    expect(importer).toHaveBeenCalledTimes(1)

    deferred.resolve({ default: fn })

    await expect(first).resolves.toBe('hello a')
    await expect(second).resolves.toBe('hello b')
    expect(importer).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  test('retries the import after a rejection and keeps the cached module when the exported function throws', async () => {
    const importError = new Error('chunk failed')
    const loaderError = new Error('loader failed')
    let shouldFailImport = true
    let shouldFailLoader = true
    const loader = vi.fn(() => {
      if (shouldFailLoader) {
        throw loaderError
      }
      return 'ok'
    })
    const importer = vi.fn(async () => {
      if (shouldFailImport) {
        throw importError
      }
      return { loader }
    })

    const wrapped = lazyFn(importer, 'loader')

    await expect(wrapped()).rejects.toBe(importError)
    expect(importer).toHaveBeenCalledTimes(1)

    shouldFailImport = false
    await expect(wrapped()).rejects.toBe(loaderError)
    expect(importer).toHaveBeenCalledTimes(2)

    shouldFailLoader = false
    await expect(wrapped()).resolves.toBe('ok')
    expect(importer).toHaveBeenCalledTimes(2)
  })
})
