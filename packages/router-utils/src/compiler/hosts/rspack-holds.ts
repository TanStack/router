/**
 * What an Rspack compilation holds (`rspackHolds`): its
 * `compilation.modules` also lists modules nothing reaches any more (a
 * rebuild at `finishMake` dropped them, or a persistent cache written by a
 * `build --watch` session restored them), and `rebuildModule` on one of
 * those can panic. The hosts' folds over a compilation's modules (their
 * records' check) go over the held ones.
 */

/** What the walk reads of a connection. */
interface RspackConnectionLike {
  originModule: { identifier: () => string } | null
  dependency?: unknown
}

/**
 * Whether a connection is Rspack's RSC client reference: the module that
 * lists a server component's `'use client'` imports for the client (no file
 * of its own) imports each of them through one. A component it holds is in
 * the app as an entry's module is: the server component that renders it
 * is. Other file-less holders (a container's exposes, a shared provide)
 * stay outside the app on purpose: the dependency's type tells them apart, not their shape.
 */
export function isClientReference(c: { dependency?: unknown }): boolean {
  return (
    (c.dependency as { type?: unknown } | undefined)?.type ===
    'rsc client reference'
  )
}

/**
 * Whether an Rspack compilation holds a module for its output, for its
 * diagnostics: a connection from no module (an entry, an include) arrives
 * at it, or at a module importing it, through any module, one of no file
 * included (a Module Federation container entry, a context module). A
 * module that a rebuild at `finishMake` left unreachable (a server fn's
 * handler module once the resolver drops the function) stays in the
 * compilation, and in the persistent cache: it is not held. Not the
 * graph's `isEntry` and `importers`, which a module of no file does not
 * ground (import protection's grants). Read once the compilation's modules
 * are final (`finishModules`), or between two rounds of builds at
 * `finishMake`; each answer is remembered.
 * `through`: narrows the walk for a reader that asks who really asks for a
 * module: `stop`, a module whose imports explain nothing (Start's own
 * server-function resolver imports every provider it lists: that import is
 * not a caller); `grounds`, modules that count as held (the providers
 * already admitted, whose imports are real).
 */
export function rspackHolds(
  compilation: {
    moduleGraph: {
      getIncomingConnections: (module: never) => Iterable<RspackConnectionLike>
    }
  },
  through?: {
    /** By `identifier()`. */
    stop?: ReadonlySet<string>
    grounds?: ReadonlySet<string>
    /**
     * Whether the build has RSC client references (default: it may).
     * Without RSC no connection is one, and reading a connection's
     * dependency to tell costs a call into the bundler per connection.
     */
    clientReferences?: boolean
  },
): (module: { identifier: () => string }) => boolean {
  type Module = { identifier: () => string }
  const incoming = (m: Module) =>
    compilation.moduleGraph.getIncomingConnections(m as never)
  const held = new Set<string>()
  const unheld = new Set<string>()
  return (start) => {
    const startKey = start.identifier()
    if (held.has(startKey)) {
      return true
    }
    if (unheld.has(startKey)) {
      return false
    }
    // each module seen, with the module it was reached from (toward `start`)
    const from = new Map<string, string | null>([[startKey, null]])
    /** `key` is held, and so is every module between it and `start` (each imports the next). */
    const holds = (key: string): true => {
      for (let k: string | null | undefined = key; k != null; k = from.get(k)) {
        held.add(k)
      }
      return true
    }
    let queue: Array<[Module, string]> = [[start, startKey]]
    while (queue.length > 0) {
      const next: Array<[Module, string]> = []
      for (const [m, key] of queue) {
        for (const c of incoming(m)) {
          const origin = c.originModule as Module | null
          if (origin === null) {
            return holds(key)
          }
          const k = origin.identifier()
          if (held.has(k) || through?.grounds?.has(k)) {
            return holds(key)
          }
          // (asked last: it reads the connection's dependency)
          if (through?.clientReferences !== false && isClientReference(c)) {
            return holds(key)
          }
          if (through?.stop?.has(k)) {
            continue
          }
          if (!from.has(k) && !unheld.has(k)) {
            from.set(k, key)
            next.push([origin, k])
          }
        }
      }
      queue = next
    }
    // (every module seen reaches no entry either: its importers were seen)
    for (const k of from.keys()) {
      unheld.add(k)
    }
    return false
  }
}
