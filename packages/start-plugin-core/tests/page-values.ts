/** Page-script helpers for comparing values a module computes on the client and on the server. */
import { pagePrelude } from './start-host'

/** Page source of `shapeOf(value)`: the value as JSON, functions spelled `'<function>'`. */
export const shapeOf = `const shapeOf = (value) => JSON.parse(JSON.stringify(value, (key, inner) => typeof inner === 'function' ? '<function>' : inner) ?? 'null')`

/**
 * Page source of `untilInDom(container, read)`: resolves with the first
 * defined `read()`, checked now and on every DOM change under `container`;
 * rejects after 8 s (inside the page run's 10 s).
 */
export const untilInDom = `const untilInDom = (container, read) =>
  new Promise((resolve, reject) => {
    const done = (settle) => {
      observer.disconnect()
      clearTimeout(timer)
      settle()
    }
    const check = () => {
      const value = read()
      if (value !== undefined) {
        done(() => resolve(value))
      }
    }
    const observer = new MutationObserver(check)
    const timer = setTimeout(
      () => done(() => reject(new Error('nothing showed: ' + container.innerHTML))),
      8000,
    )
    observer.observe(container, { subtree: true, childList: true, characterData: true, attributes: true })
    check()
  })`

/**
 * A page expression of `middleware`'s options the client sees: `type`, and
 * whether `server` / `validator` ship (absent on the client, SPEC J4.8; other
 * fields are free, SPEC §5.19).
 */
export const clientMiddlewareOf = (middleware: string) =>
  `((options) => ({ type: options.type, server: options.server !== undefined, validator: options.validator !== undefined }))(${middleware}.options)`

/** What `clientMiddlewareOf` gives for a client middleware of `type`. */
export const clientMiddleware = (type: 'request' | 'function') => ({
  type,
  server: false,
  validator: false,
})

/** Runs a page-style `script` (with `module`, the prelude and `shapeOf` in scope) in Node on a server module. */
export function runOnServerModule<T = unknown>(
  module: Record<string, any>,
  script: string,
): Promise<T> {
  return new Function(
    'module',
    `return (async () => {\n${pagePrelude}\n${shapeOf}\n${script}\n})()`,
  )(module) as Promise<T>
}
