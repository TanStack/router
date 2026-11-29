/**
 * The serial openers' close, registered with `onTestFinished` before the
 * start begins (outside a test it throws first). Concurrent files use the
 * fixtures of `./test`.
 */
import { onTestFinished } from 'vitest'

export function closeAtEnd<T extends { close: () => unknown }>(
  start: () => Promise<T>,
): Promise<T>
export function closeAtEnd<T>(
  start: () => Promise<T>,
  close: (opened: T) => unknown,
): Promise<T>
export function closeAtEnd(
  start: () => Promise<any>,
  close = (opened: any) => opened.close(),
) {
  // (registered first: outside a test, it throws before the start)
  onTestFinished(() => starting.then(close, () => {}))
  const starting = start()
  return starting
}
