/**
 * A trap on a page's global names (SPEC G7): `globalTrapSource` is an
 * expression to run before the page's code that defines each name as an
 * accessor and records reads, writes, own-property probes and definitions
 * (`<kind> <name>`). An `in` probe cannot be recorded; the accessor makes it
 * true, so what the guarded code then touches is recorded.
 */
export function globalTrapSource(options: {
  /** A JavaScript expression that evaluates to the names (an array). */
  names: string
  /** Record the stack of each touch after its kind and name. */
  stacks?: boolean
}): string {
  return `(() => {
  // (not called names: the expression may read a binding of that name)
  const trappedNames = [...${options.names}]
  const trapped = new Set(trappedNames)
  const touched = []
  const record = (kind, name) => {
    touched.push(kind + ' ' + String(name)${options.stacks ? ` + '\\n' + new Error().stack` : ''})
  }
  const describe = Object.getOwnPropertyDescriptor
  const define = Object.defineProperty
  const accessors = new Map()
  for (const name of trappedNames) {
    let value
    const accessor = {
      configurable: true,
      get() {
        record('read', name)
        return value
      },
      set(next) {
        record('write', name)
        value = next
      },
    }
    accessors.set(name, accessor.get)
    define(globalThis, name, accessor)
  }
  // Own-property probes and definitions on the global object
  const wrap = (owner, method, kind, objectOf, keysOf) => {
    const original = owner[method]
    define(owner, method, {
      configurable: true,
      writable: true,
      value: {
        [method](...args) {
          if (objectOf(this, args) === globalThis) {
            for (const key of keysOf(args)) {
              if (trapped.has(key)) {
                record(kind, key)
              }
            }
          }
          return Reflect.apply(original, this, args)
        },
      }[method],
    })
  }
  const self = (that) => that
  const first = (_, args) => args[0]
  const key0 = (args) => [args[0]]
  const key1 = (args) => [args[1]]
  wrap(Object.prototype, 'hasOwnProperty', 'probe', self, key0)
  wrap(Object.prototype, 'propertyIsEnumerable', 'probe', self, key0)
  wrap(Object, 'hasOwn', 'probe', first, key1)
  wrap(Object, 'getOwnPropertyDescriptor', 'probe', first, key1)
  wrap(Reflect, 'getOwnPropertyDescriptor', 'probe', first, key1)
  wrap(Reflect, 'has', 'probe', first, key1)
  wrap(Object, 'defineProperty', 'define', first, key1)
  wrap(Reflect, 'defineProperty', 'define', first, key1)
  wrap(Object, 'defineProperties', 'define', first, (args) =>
    args[1] && typeof args[1] === 'object' ? Reflect.ownKeys(args[1]) : [],
  )
  return () => [
    ...touched,
    // A name deleted or redefined since (without a recorded definition:
    // \`delete\`, or a definition through another realm)
    ...trappedNames
      .filter((name) => describe(globalThis, name)?.get !== accessors.get(name))
      .map((name) => 'redefined ' + name),
  ]
})()`
}
