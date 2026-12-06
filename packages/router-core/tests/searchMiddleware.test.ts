import { describe, expect, test } from 'vitest'
import { retainSearchParams, stripSearchParams } from '../src/searchMiddleware'

describe('searchMiddleware - mutation prevention', () => {
  describe('retainSearchParams', () => {
    test('should not mutate original search object', () => {
      const originalSearch = { id: '1', filter: 'active', page: '2' }
      const originalCopy = { ...originalSearch }

      const middleware = retainSearchParams(['id', 'filter'])

      // next() returns object without 'id' and 'filter' keys
      // so retainSearchParams should add them from search
      const result = middleware({
        search: originalSearch,
        next: () =>
          ({
            search: { page: 'new' },
            meta: {},
          }) as any,
      })

      expect(originalSearch).toEqual(originalCopy)
      expect(originalSearch).toEqual({ id: '1', filter: 'active', page: '2' })
      expect(result).toEqual({ id: '1', filter: 'active', page: 'new' })
      expect(result).not.toBe(originalSearch)
    })

    test('should work correctly when same reference is reused', () => {
      const sharedSearch = { id: '1', filter: 'active', page: '1' }
      const middleware = retainSearchParams(['id', 'filter'])

      // next() returns object without 'id' and 'filter' keys
      const result1 = middleware({
        search: sharedSearch,
        next: () =>
          ({
            search: { page: '2' },
            meta: {},
          }) as any,
      })

      expect(sharedSearch).toEqual({ id: '1', filter: 'active', page: '1' })
      expect(result1).toEqual({ id: '1', filter: 'active', page: '2' })

      const result2 = middleware({
        search: sharedSearch,
        next: () =>
          ({
            search: { page: '3' },
            meta: {},
          }) as any,
      })

      expect(sharedSearch).toEqual({ id: '1', filter: 'active', page: '1' })
      expect(result2).toEqual({ id: '1', filter: 'active', page: '3' })
    })

    test('should handle retainSearchParams(true) correctly', () => {
      const originalSearch = { id: '1', filter: 'active' }
      const originalCopy = { ...originalSearch }

      const middleware = retainSearchParams(true)

      const result = middleware({
        search: originalSearch,
        next: () =>
          ({
            search: { id: '2' },
            meta: {},
          }) as any,
      })

      expect(originalSearch).toEqual(originalCopy)
      expect(result).toEqual({ id: '2', filter: 'active' })
    })

    test('uses own properties only so Object.prototype and hijacked prototype keys are not copied', () => {
      const searchWithOwnToString = Object.assign(Object.create(null), {
        toString: 'custom-value',
        page: '1',
      })
      const middlewareToString = retainSearchParams([
        'toString',
        'constructor',
      ] as any)
      const res1 = middlewareToString({
        search: searchWithOwnToString,
        next: () => ({ search: { page: '2' }, meta: {} }) as any,
      })
      expect(res1).toEqual({ page: '2', toString: 'custom-value' })
      expect(Object.prototype.hasOwnProperty.call(res1, 'constructor')).toBe(
        false,
      )

      const hijacked = Object.create({ isAdmin: true })
      hijacked.page = '1'
      const middlewareAdmin = retainSearchParams(['isAdmin'] as any)
      const res2 = middlewareAdmin({
        search: hijacked,
        next: () => ({ search: { page: '2' }, meta: {} }) as any,
      })
      expect(res2).toEqual({ page: '2' })
      expect((res2 as any).isAdmin).toBeUndefined()

      const protoSearch = JSON.parse(
        '{"__proto__":{"isAdmin":true},"page":"1"}',
      )
      const middlewareProto = retainSearchParams(['__proto__'] as any)
      const res3 = middlewareProto({
        search: protoSearch,
        next: () => ({ search: { page: '2' }, meta: {} }) as any,
      })
      expect(Object.getPrototypeOf(res3)).toBe(Object.prototype)
      expect((res3 as any).isAdmin).toBeUndefined()
      expect(Object.prototype.hasOwnProperty.call(res3, '__proto__')).toBe(true)
    })

    test('retainSearchParams(true) handles defaulted Object.prototype keys and own __proto__ safely', () => {
      const middleware = retainSearchParams(true)
      const protoSearch = JSON.parse(
        '{"__proto__":{"isAdmin":true},"page":"1"}',
      )
      const res = middleware({
        search: protoSearch,
        next: () =>
          ({
            search: { page: '2', constructor: 'default-ctor' },
            meta: {
              defaulted: new Map<string, unknown>([
                ['constructor', 'default-ctor'],
                ['__proto__', 'default-proto'],
              ]),
            },
          }) as any,
      })
      expect(Object.getPrototypeOf(res)).toBe(Object.prototype)
      expect((res as any).isAdmin).toBeUndefined()
      expect((res as any).constructor).toBe('default-ctor')
      expect(Object.prototype.hasOwnProperty.call(res, '__proto__')).toBe(true)
      expect((res as any).__proto__).toEqual({ isAdmin: true })
    })

    test('does not materialize absent keys or copy inherited constructor when defaulted', () => {
      const middlewareMissing = retainSearchParams(['missing'] as any)
      const resMissing = middlewareMissing({
        search: { page: '1' },
        next: () => ({ search: { page: '2' }, meta: {} }) as any,
      })
      expect(Object.prototype.hasOwnProperty.call(resMissing, 'missing')).toBe(
        false,
      )

      const middlewareCtor = retainSearchParams(['constructor'] as any)
      const resCtor = middlewareCtor({
        search: { page: '1' },
        next: () =>
          ({
            search: { page: '2', constructor: 'default-ctor' },
            meta: {
              defaulted: new Map([['constructor', 'default-ctor']]),
            },
          }) as any,
      })
      expect((resCtor as any).constructor).toBe('default-ctor')
    })
  })

  describe('stripSearchParams', () => {
    test('should not mutate original search object (array input)', () => {
      const originalSearch = { id: '1', filter: 'active', page: '1' }
      const originalCopy = { ...originalSearch }

      const middleware = stripSearchParams(['filter', 'page'])

      const result = middleware({
        search: originalSearch,
        next: (search) => search,
      })

      expect(originalSearch).toEqual(originalCopy)
      expect(originalSearch).toEqual({ id: '1', filter: 'active', page: '1' })
      expect(result).toEqual({ id: '1' })
      expect(result).not.toBe(originalSearch)
    })

    test('should not mutate original search object (object input)', () => {
      const originalSearch = { id: '1', filter: 'active', status: 'done' }
      const originalCopy = { ...originalSearch }

      const middleware = stripSearchParams({ filter: 'active', status: 'done' })

      const result = middleware({
        search: originalSearch,
        next: (search) => search,
      })

      expect(originalSearch).toEqual(originalCopy)
      expect(originalSearch).toEqual({
        id: '1',
        filter: 'active',
        status: 'done',
      })
      expect(result).toEqual({ id: '1' })
      expect(result).not.toBe(originalSearch)
    })

    test('should work correctly when same reference is reused', () => {
      const sharedSearch = { id: '1', filter: 'active', page: '1' }
      const middleware = stripSearchParams(['filter', 'page'])

      const result1 = middleware({
        search: sharedSearch,
        next: (search) => search,
      })

      expect(sharedSearch).toEqual({ id: '1', filter: 'active', page: '1' })
      expect(result1).toEqual({ id: '1' })

      const result2 = middleware({
        search: sharedSearch,
        next: (search) => search,
      })

      expect(sharedSearch).toEqual({ id: '1', filter: 'active', page: '1' })
      expect(result2).toEqual({ id: '1' })
    })

    test('should handle stripSearchParams(true) correctly', () => {
      const originalSearch = { id: '1', filter: 'active' }
      const originalCopy = { ...originalSearch }

      const middleware = stripSearchParams(true)

      const result = middleware({
        search: originalSearch,
        next: (search) => search,
      })

      expect(originalSearch).toEqual(originalCopy)
      expect(result).toEqual({})
    })
  })
})
