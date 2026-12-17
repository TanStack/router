import { isNotFound } from '@tanstack/router-core'
import { renderBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type * as Solid from 'solid-js'
import type { NotFoundError } from '@tanstack/router-core'

// Solid wraps non-Error throws in an Error and stores the original thrown value
// on `cause`, so component-thrown `notFound()` needs one extra unwrapping step.
export function getNotFound(error: Error) {
  if (isNotFound(error)) {
    return error
  }

  const cause = error.cause
  if (isNotFound(cause)) {
    return cause
  }

  return undefined
}

export function CatchNotFound(props: {
  fallback?: (error: NotFoundError) => Solid.JSX.Element
  onCatch?: (error: NotFoundError) => void
  children: Solid.JSX.Element
}) {
  const router = useRouter()

  return renderBoundary(
    props,
    () => router.stores.published.get,
    (error) => {
      const miss = getNotFound(error)
      if (!miss) {
        throw error
      }
      props.onCatch?.(miss)
      return () => props.fallback?.(miss)
    },
  )
}

export function DefaultGlobalNotFound() {
  return <p>Not Found</p>
}
