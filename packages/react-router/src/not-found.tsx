import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { isNotFound } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { CatchBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { ErrorInfo } from 'react'
import type { NotFoundError } from '@tanstack/router-core'

export function CatchNotFound(props: {
  fallback?: (error: NotFoundError) => React.ReactElement
  onCatch?: (error: NotFoundError, errorInfo: ErrorInfo) => void
  children: React.ReactNode
}) {
  const router = useRouter()
  const matchesStore = router.stores.matches
  let ref: React.RefObject<CatchBoundary | null> | undefined

  if (!(isServer ?? router.isServer)) {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const boundaryRef = React.useRef<CatchBoundary>(null)
    ref = boundaryRef
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    useSelector(matchesStore, (matches) =>
      boundaryRef.current?.state.error ? matches : 0,
    )
  }

  return (
    <CatchBoundary
      ref={ref}
      getResetKey={() => matchesStore.get()}
      onCatch={props.onCatch as any}
      errorComponent={({ error }) => {
        if (!isNotFound(error)) {
          throw error
        }
        return props.fallback?.(error)
      }}
    >
      {props.children}
    </CatchBoundary>
  )
}

export function DefaultGlobalNotFound() {
  return <p>Not Found</p>
}
