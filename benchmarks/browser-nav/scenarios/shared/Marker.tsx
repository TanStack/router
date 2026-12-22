import { useLayoutEffect, useState } from 'react'
import { bench } from './bench-client.ts'

declare module 'react' {
  interface HTMLAttributes<T> {
    elementtiming?: string
  }
}

/**
 * Visible heading that marks a committed route. The key comes from the
 * route's loader nonce, so every navigation inserts a new element and emits a
 * new Element Timing entry, including same-route param changes.
 */
export function Marker({ id, nonce }: { id: string; nonce: number }) {
  useLayoutEffect(() => {
    bench.commit(id, nonce)
  }, [id, nonce])
  return (
    <h2
      key={nonce}
      data-testid="marker"
      data-marker={id}
      elementtiming={`${id}#${nonce}`}
    >
      Route {id} · load #{nonce}
    </h2>
  )
}

export function RoutePage({ id, nonce }: { id: string; nonce: number }) {
  return (
    <section>
      <Marker id={id} nonce={nonce} />
      <p>
        This page is rendered by the TanStack Router browser navigation
        benchmark. Its markup is identical on every route, so only routing and
        code splitting differ between steps.
      </p>
    </section>
  )
}

/**
 * Route page whose Marker is keyed to the click that mounted it, for routes
 * that can render cached loader data without running their loader. A
 * navigation that keeps the page mounted (same route, new params or search)
 * gets no new Marker, so do not measure such steps with it.
 */
export function MountedRoutePage({ id }: { id: string }) {
  const [nonce] = useState(() => bench.mount())
  return <RoutePage id={id} nonce={nonce} />
}
