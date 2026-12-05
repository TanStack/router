import { describe, expectTypeOf, test } from 'vitest'
import type { JSONValidationError, ParsedLocation, ValidateJSON } from '../src'

type IsValidJSON<T> = [T] extends [ValidateJSON<T>] ? true : false

describe('ValidateJSON', () => {
  describe('primitives', () => {
    test('allows JSON primitives, undefined, void, bigint, and symbol', () => {
      expectTypeOf<ValidateJSON<string>>().toEqualTypeOf<string>()
      expectTypeOf<ValidateJSON<number>>().toEqualTypeOf<number>()
      expectTypeOf<ValidateJSON<boolean>>().toEqualTypeOf<boolean>()
      expectTypeOf<ValidateJSON<bigint>>().toEqualTypeOf<bigint>()
      expectTypeOf<ValidateJSON<symbol>>().toEqualTypeOf<symbol>()
      expectTypeOf<ValidateJSON<null>>().toEqualTypeOf<null>()
      expectTypeOf<ValidateJSON<undefined>>().toEqualTypeOf<undefined>()
      expectTypeOf<ValidateJSON<void>>().toEqualTypeOf<void>()
    })

    test('preserves literal types, template literals, enums, unique symbols, and branded primitives', () => {
      enum Direction {
        Up = 'UP',
        Down = 'DOWN',
      }
      enum Status {
        Ok = 0,
        Err = 1,
      }
      const brand = Symbol('brand')
      const sym = Symbol('unique')
      type UserId = string & { readonly [brand]: 'UserId' }

      expectTypeOf<ValidateJSON<'hello'>>().toEqualTypeOf<'hello'>()
      expectTypeOf<ValidateJSON<42>>().toEqualTypeOf<42>()
      expectTypeOf<ValidateJSON<true>>().toEqualTypeOf<true>()
      expectTypeOf<ValidateJSON<false>>().toEqualTypeOf<false>()
      expectTypeOf<ValidateJSON<1n>>().toEqualTypeOf<1n>()
      expectTypeOf<ValidateJSON<typeof sym>>().toEqualTypeOf<typeof sym>()
      expectTypeOf<
        ValidateJSON<`user_${number}`>
      >().toEqualTypeOf<`user_${number}`>()
      expectTypeOf<ValidateJSON<Direction>>().toEqualTypeOf<Direction>()
      expectTypeOf<ValidateJSON<Status>>().toEqualTypeOf<Status>()
      expectTypeOf<ValidateJSON<UserId>>().toEqualTypeOf<UserId>()
    })

    test('preserves unions of primitives', () => {
      type PrimitiveUnion =
        | string
        | number
        | boolean
        | bigint
        | symbol
        | null
        | undefined
      expectTypeOf<
        ValidateJSON<PrimitiveUnion>
      >().toEqualTypeOf<PrimitiveUnion>()
      expectTypeOf<IsValidJSON<PrimitiveUnion>>().toEqualTypeOf<true>()
    })
  })

  describe('plain objects, interfaces, and records', () => {
    test('allows plain, nested, optional, readonly, and empty objects', () => {
      interface Empty {}
      interface User {
        readonly id: number
        name: string
        nickname?: string
        meta: {
          active: boolean
          score: number | null
        }
      }

      expectTypeOf<ValidateJSON<{}>>().toEqualTypeOf<{}>()
      expectTypeOf<ValidateJSON<Empty>>().toEqualTypeOf<Empty>()
      expectTypeOf<ValidateJSON<User>>().toEqualTypeOf<User>()
      expectTypeOf<IsValidJSON<{}>>().toEqualTypeOf<true>()
      expectTypeOf<IsValidJSON<Empty>>().toEqualTypeOf<true>()
      expectTypeOf<IsValidJSON<User>>().toEqualTypeOf<true>()

      type OptionalOnly = { page?: number; sort?: 'asc' | 'desc' }
      expectTypeOf<ValidateJSON<OptionalOnly>>().toEqualTypeOf<OptionalOnly>()
      expectTypeOf<IsValidJSON<OptionalOnly>>().toEqualTypeOf<true>()
    })

    test('allows Record types with JSON values and Record<string, never>', () => {
      expectTypeOf<ValidateJSON<Record<string, number>>>().toEqualTypeOf<
        Record<string, number>
      >()
      expectTypeOf<
        ValidateJSON<Record<string, string | null | undefined>>
      >().toEqualTypeOf<Record<string, string | null | undefined>>()
      expectTypeOf<ValidateJSON<Record<string, never>>>().toEqualTypeOf<
        Record<string, never>
      >()
      expectTypeOf<IsValidJSON<Record<string, number>>>().toEqualTypeOf<true>()
      expectTypeOf<IsValidJSON<Record<string, never>>>().toEqualTypeOf<true>()
    })

    test('allows discriminated unions of valid plain objects', () => {
      type Action =
        | { type: 'increment'; amount: number }
        | { type: 'reset'; reason?: string }
      expectTypeOf<ValidateJSON<Action>>().toEqualTypeOf<Action>()
      expectTypeOf<IsValidJSON<Action>>().toEqualTypeOf<true>()
    })

    test('does not falsely reject plain objects structurally matching Error', () => {
      type Message = { name: string; message: string }
      type Notification = { name: string; message: string; stack?: string }
      expectTypeOf<ValidateJSON<Message>>().toEqualTypeOf<Message>()
      expectTypeOf<IsValidJSON<Message>>().toEqualTypeOf<true>()
      expectTypeOf<ValidateJSON<Notification>>().toEqualTypeOf<Notification>()
      expectTypeOf<IsValidJSON<Notification>>().toEqualTypeOf<true>()
    })

    test('allows phantom object brands and symbol keys with valid values, while rejecting invalid values under symbol keys', () => {
      const brandSym = Symbol('brand')
      const optionalBrandSym = Symbol('optionalBrand')
      const metaSym = Symbol('meta')

      type ZodStyleBranded = { page?: number } & {
        [brandSym]: { PageSearch: true }
      }
      type OptionalBranded = { id: string } & {
        readonly [optionalBrandSym]?: { readonly Item: 'Item' }
      }
      type SymbolKeyed = { a: number; [metaSym]: string }

      expectTypeOf<
        ValidateJSON<ZodStyleBranded>
      >().branded.toEqualTypeOf<ZodStyleBranded>()
      expectTypeOf<IsValidJSON<ZodStyleBranded>>().toEqualTypeOf<true>()
      expectTypeOf<
        ValidateJSON<OptionalBranded>
      >().branded.toEqualTypeOf<OptionalBranded>()
      expectTypeOf<IsValidJSON<OptionalBranded>>().toEqualTypeOf<true>()
      expectTypeOf<ValidateJSON<SymbolKeyed>>().toEqualTypeOf<SymbolKeyed>()
      expectTypeOf<IsValidJSON<SymbolKeyed>>().toEqualTypeOf<true>()
      expectTypeOf<ValidateJSON<Record<PropertyKey, string>>>().toEqualTypeOf<
        Record<PropertyKey, string>
      >()
      expectTypeOf<
        IsValidJSON<Record<PropertyKey, string>>
      >().toEqualTypeOf<true>()

      expectTypeOf<
        ValidateJSON<{ a: number; [metaSym]: () => void }>
      >().toEqualTypeOf<{
        a: number
        [metaSym]: JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      }>()
      expectTypeOf<
        IsValidJSON<{ a: number; [metaSym]: () => void }>
      >().toEqualTypeOf<false>()
      expectTypeOf<
        IsValidJSON<Record<PropertyKey, unknown>>
      >().toEqualTypeOf<false>()
    })
  })

  describe('arrays and tuples', () => {
    test('allows mutable arrays, readonly arrays, and nested arrays of objects', () => {
      type Nested = Array<{ id: number; tags: ReadonlyArray<string> }>
      expectTypeOf<ValidateJSON<Array<string>>>().toEqualTypeOf<Array<string>>()
      expectTypeOf<ValidateJSON<ReadonlyArray<number>>>().toEqualTypeOf<
        ReadonlyArray<number>
      >()
      expectTypeOf<ValidateJSON<Nested>>().toEqualTypeOf<Nested>()
      expectTypeOf<IsValidJSON<Nested>>().toEqualTypeOf<true>()
    })

    test('preserves fixed, readonly, empty, optional, and variadic tuples', () => {
      expectTypeOf<ValidateJSON<[string, number]>>().toEqualTypeOf<
        [string, number]
      >()
      expectTypeOf<
        ValidateJSON<readonly [string, { count: number }]>
      >().toEqualTypeOf<readonly [string, { count: number }]>()
      expectTypeOf<ValidateJSON<[]>>().toEqualTypeOf<[]>()
      expectTypeOf<ValidateJSON<readonly []>>().toEqualTypeOf<readonly []>()
      expectTypeOf<ValidateJSON<[string?]>>().toEqualTypeOf<[string?]>()
      expectTypeOf<ValidateJSON<readonly [string?, number?]>>().toEqualTypeOf<
        readonly [string?, number?]
      >()
      expectTypeOf<ValidateJSON<[string, ...Array<number>]>>().toEqualTypeOf<
        [string, ...Array<number>]
      >()
      expectTypeOf<ValidateJSON<[...Array<string>, number]>>().toEqualTypeOf<
        [...Array<string>, number]
      >()
      expectTypeOf<
        ValidateJSON<readonly [string, ...ReadonlyArray<number>]>
      >().toEqualTypeOf<readonly [string, ...ReadonlyArray<number>]>()
      expectTypeOf<
        ValidateJSON<readonly [name: string, count: number]>
      >().toEqualTypeOf<readonly [name: string, count: number]>()
    })

    test('rejects arrays and tuples containing invalid elements', () => {
      expectTypeOf<ValidateJSON<Array<() => void>>>().toEqualTypeOf<
        Array<
          JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
        >
      >()
      expectTypeOf<ValidateJSON<ReadonlyArray<Date>>>().toEqualTypeOf<
        ReadonlyArray<
          JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
        >
      >()
      expectTypeOf<ValidateJSON<[string, () => void]>>().toEqualTypeOf<
        [
          string,
          JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>,
        ]
      >()
      expectTypeOf<ValidateJSON<[string, unknown]>>().toEqualTypeOf<
        [
          string,
          JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>,
        ]
      >()
      expectTypeOf<IsValidJSON<Array<() => void>>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<ReadonlyArray<Date>>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<[string, () => void]>>().toEqualTypeOf<false>()
    })

    test('rejects arrays with extra properties', () => {
      type ExtraFnArray = Array<string> & { fn: () => void }
      type ExtraDataArray = Array<string> & { extra: number }
      expectTypeOf<IsValidJSON<ExtraFnArray>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<ExtraDataArray>>().toEqualTypeOf<false>()
    })
  })

  describe('recursive types', () => {
    test('handles recursive JSON unions through arrays and records without excessive stack depth', () => {
      type Json =
        | string
        | number
        | boolean
        | null
        | Array<Json>
        | { [key: string]: Json }

      type ReadonlyJson =
        | string
        | number
        | boolean
        | null
        | ReadonlyArray<ReadonlyJson>
        | { readonly [key: string]: ReadonlyJson }

      expectTypeOf<ValidateJSON<Json>>().branded.toEqualTypeOf<Json>()
      expectTypeOf<IsValidJSON<Json>>().toEqualTypeOf<true>()
      expectTypeOf<
        ValidateJSON<ReadonlyJson>
      >().branded.toEqualTypeOf<ReadonlyJson>()
      expectTypeOf<IsValidJSON<ReadonlyJson>>().toEqualTypeOf<true>()
    })

    test('handles recursive interfaces, mutual recursion, tuples recursing through arrays, and ParsedLocation', () => {
      interface TreeNode {
        id: string
        children?: Array<TreeNode>
      }

      type MutualA = { b?: MutualB; label: string }
      type MutualB = { a?: MutualA; count: number }

      type RecursiveTuple = readonly [string, ReadonlyArray<RecursiveTuple>]

      expectTypeOf<ValidateJSON<TreeNode>>().branded.toEqualTypeOf<TreeNode>()
      expectTypeOf<IsValidJSON<TreeNode>>().toEqualTypeOf<true>()
      expectTypeOf<ValidateJSON<MutualA>>().branded.toEqualTypeOf<MutualA>()
      expectTypeOf<IsValidJSON<MutualA>>().toEqualTypeOf<true>()
      expectTypeOf<
        ValidateJSON<RecursiveTuple>
      >().branded.toEqualTypeOf<RecursiveTuple>()
      expectTypeOf<IsValidJSON<RecursiveTuple>>().toEqualTypeOf<true>()

      expectTypeOf<
        IsValidJSON<ParsedLocation<{ page?: number }>>
      >().toEqualTypeOf<true>()
      expectTypeOf<IsValidJSON<ParsedLocation<{}>>>().toEqualTypeOf<true>()
    })

    test('rejects recursive types containing non-JSON leaves', () => {
      type BadTree = {
        id: string
        onClick?: () => void
        children?: Array<BadTree>
      }
      expectTypeOf<IsValidJSON<BadTree>>().toEqualTypeOf<false>()
    })
  })

  describe('non-JSON and non-plain-object types', () => {
    test('rejects functions, constructors, and callable objects', () => {
      type Callable = { (): void; label: string }
      type Constructable = { new (): { x: number }; tag: string }

      expectTypeOf<ValidateJSON<() => void>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<(a: string) => number>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Function>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<typeof Date>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<abstract new (...args: Array<any>) => object>
      >().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Callable>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Constructable>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<(...args: never) => void>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<new (...args: never) => object>
      >().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<abstract new (...args: never) => object>
      >().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
    })

    test('rejects functions in properties, optional properties, and unions', () => {
      expectTypeOf<ValidateJSON<{ fn: () => void }>>().toEqualTypeOf<{
        fn: JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      }>()
      expectTypeOf<ValidateJSON<{ fn?: () => void }>>().toEqualTypeOf<{
        fn?:
          | JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
          | undefined
      }>()
      expectTypeOf<ValidateJSON<string | (() => void)>>().toEqualTypeOf<
        | string
        | JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<{ kind: 'a'; fn: () => void } | { kind: 'b'; n: number }>
      >().toEqualTypeOf<
        | {
            kind: 'a'
            fn: JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
          }
        | { kind: 'b'; n: number }
      >()
      expectTypeOf<IsValidJSON<{ fn?: () => void }>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<string | (() => void)>>().toEqualTypeOf<false>()
      expectTypeOf<
        IsValidJSON<{ kind: 'a'; fn: () => void } | { kind: 'b'; n: number }>
      >().toEqualTypeOf<false>()
    })

    test('rejects built-in non-plain objects with a concise error', () => {
      expectTypeOf<ValidateJSON<Date>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<RegExp>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Map<string, number>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<ReadonlyMap<string, number>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Set<string>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<ReadonlySet<string>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<WeakMap<object, string>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<WeakSet<object>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Promise<string>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<PromiseLike<string>>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<ArrayBuffer>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<Uint8Array>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<DataView>>().toEqualTypeOf<
        JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<Date | null>
      >().toEqualTypeOf<JSONValidationError<'Type is not JSON-serializable; set structuralSharing: false'> | null>()
      expectTypeOf<IsValidJSON<Date | null>>().toEqualTypeOf<false>()
    })

    test('rejects Error (ES2022+), class instances with methods or only private/protected members, boxed primitives, and bare object', () => {
      class EmptyClass {}
      class WithMethod {
        count = 0
        inc() {
          this.count += 1
        }
      }
      class WithPrivate {
        private secret = 'hidden'
        // keep unused private field valid under strict checks
        private _read() {
          return this.secret
        }
      }
      class PrivateFieldOnly {
        private secret = 'hidden'
      }
      class ProtectedFieldOnly {
        protected secret = 'hidden'
      }
      class HashPrivateOnly {
        #secret = 'hidden'
      }

      // EmptyClass is structurally identical to {} in TypeScript, so it is allowed.
      // Among classes with no public members, only those declaring private, protected,
      // or #private members are rejected.
      expectTypeOf<ValidateJSON<EmptyClass>>().toEqualTypeOf<EmptyClass>()
      expectTypeOf<IsValidJSON<EmptyClass>>().toEqualTypeOf<true>()

      // Error is rejected under ES2022+ lib targets via its optional `cause?: unknown` property.
      // Error is intentionally omitted from JSONNonPlainObject because plain `{ name: string; message: string }`
      // objects structurally extend Error across all lib targets.
      expectTypeOf<IsValidJSON<Error>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<WithMethod>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<WithPrivate>>().toEqualTypeOf<false>()
      expectTypeOf<ValidateJSON<PrivateFieldOnly>>().toEqualTypeOf<
        JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<ProtectedFieldOnly>>().toEqualTypeOf<
        JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<HashPrivateOnly>>().toEqualTypeOf<
        JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<object>>().toEqualTypeOf<
        JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<
        ValidateJSON<object | null>
      >().toEqualTypeOf<JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'> | null>()
      expectTypeOf<ValidateJSON<{} | null>>().toEqualTypeOf<{} | null>()
      expectTypeOf<IsValidJSON<Object>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<String>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<Number>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<Boolean>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<BigInt>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<Symbol>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<URL>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<AbortController>>().toEqualTypeOf<false>()
      expectTypeOf<ValidateJSON<<T>(x: T) => T>>().toEqualTypeOf<
        JSONValidationError<'Function is not JSON-serializable; set structuralSharing: false'>
      >()
    })
  })

  describe('unknown, any, and never', () => {
    test('rejects top-level, nested, array, and record unknown with a clear error', () => {
      expectTypeOf<ValidateJSON<unknown>>().toEqualTypeOf<
        JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      >()
      expectTypeOf<ValidateJSON<{ a: unknown }>>().toEqualTypeOf<{
        a: JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
      }>()
      expectTypeOf<ValidateJSON<Record<string, unknown>>>().toEqualTypeOf<
        Record<
          string,
          JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
        >
      >()
      expectTypeOf<ValidateJSON<Array<unknown>>>().toEqualTypeOf<
        Array<
          JSONValidationError<'Type may not be JSON-serializable; set structuralSharing: false'>
        >
      >()
      expectTypeOf<IsValidJSON<unknown>>().toEqualTypeOf<false>()
      expectTypeOf<IsValidJSON<{ a: unknown }>>().toEqualTypeOf<false>()
      expectTypeOf<
        IsValidJSON<Record<string, unknown>>
      >().toEqualTypeOf<false>()
    })

    test('passes any through consistently', () => {
      expectTypeOf<ValidateJSON<any>>().toEqualTypeOf<any>()
      expectTypeOf<ValidateJSON<{ a: any }>>().toEqualTypeOf<{ a: any }>()
      expectTypeOf<ValidateJSON<Record<string, any>>>().toEqualTypeOf<
        Record<string, any>
      >()
      expectTypeOf<ValidateJSON<Array<any>>>().toEqualTypeOf<Array<any>>()
      expectTypeOf<IsValidJSON<any>>().toEqualTypeOf<true>()
      expectTypeOf<IsValidJSON<{ a: any }>>().toEqualTypeOf<true>()
    })

    test('preserves never', () => {
      expectTypeOf<ValidateJSON<never>>().toEqualTypeOf<never>()
      expectTypeOf<ValidateJSON<{ a: never }>>().toEqualTypeOf<{ a: never }>()
      expectTypeOf<ValidateJSON<Array<never>>>().toEqualTypeOf<Array<never>>()
      expectTypeOf<IsValidJSON<never>>().toEqualTypeOf<true>()
    })
  })
})
