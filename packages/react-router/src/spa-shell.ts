import * as React from 'react'
import type { AnyRouteMatch, AnyRouter } from '@tanstack/router-core'

/**
 * Like `useSelector` for a store of matches, but what hydrates gets those of the
 * document. React hydrates the content of a boundary late, and the first load
 * can have published its page by then.
 */
export function useShellSelector<T>(
  router: AnyRouter,
  store: AnyRouter['stores']['published' | 'matches'],
  select: (matches: Array<AnyRouteMatch>) => T,
): T {
  return React.useSyncExternalStore(
    React.useCallback(
      (notify: () => void) => store.subscribe(notify).unsubscribe,
      [store],
    ),
    () => select(store.get()),
    () => select(router._shell ?? store.get()),
  )
}
