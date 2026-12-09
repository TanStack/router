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
  if (isNotFound(error)) {
    return error as NotFoundError & { isNotFound: true }
  }

  if (isNotFound((error as any)?.cause)) {
    return (error as any).cause as NotFoundError & { isNotFound: true }
  }

  return undefined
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
      errorComponent={({ error }) => {
        const notFoundError = getNotFound(error)
        if (!notFoundError) {
          throw error
        }
        return props.fallback?.(notFoundError)
      }}
    >
      {props.children}
    </CatchBoundary>
  )
}

export function DefaultGlobalNotFound() {
  return <p>Not Found</p>
}
