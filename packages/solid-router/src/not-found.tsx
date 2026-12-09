import { isNotFound } from '@tanstack/router-core'
import { CatchBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type * as Solid from 'solid-js'
import type { NotFoundError } from '@tanstack/router-core'

// Solid wraps non-Error throws in an Error and stores the original thrown value
// on `cause`, so component-thrown `notFound()` needs one extra unwrapping step.
export function getNotFound(
  error: unknown,
): (NotFoundError & { isNotFound: true }) | undefined {
  return (
    isNotFound(error)
      ? error
      : isNotFound((error as any)?.cause)
        ? (error as any).cause
        : undefined
  ) as (NotFoundError & { isNotFound: true }) | undefined
}

export function CatchNotFound(props: {
  fallback?: (error: NotFoundError) => Solid.JSX.Element
  onCatch?: (error: NotFoundError) => void
  children: Solid.JSX.Element
}) {
  const router = useRouter()

  return (
    <CatchBoundary
      getResetKey={() =>
        `${router.stores.location.get().pathname}\0${router.stores.status.get()}`
      }
      onCatch={(error) => {
        const notFoundError = getNotFound(error)
        if (!notFoundError) {
          throw error
        }
        props.onCatch?.(notFoundError)
      }}
      // `onCatch` already filters non-not-found errors before rendering fallback.
      errorComponent={({ error }) => props.fallback?.(getNotFound(error)!)}
    >
      {props.children}
    </CatchBoundary>
  )
}

export function DefaultGlobalNotFound() {
  return <p>Not Found</p>
}
