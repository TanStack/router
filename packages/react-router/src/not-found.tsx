import * as React from 'react'
import { isNotFound } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useSelector } from '@tanstack/react-store'
import { RouteBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { ErrorInfo } from 'react'
import type { NotFoundError } from '@tanstack/router-core'

export function CatchNotFound(props: {
  fallback?: (error: NotFoundError) => React.ReactElement
  onCatch?: (error: NotFoundError, errorInfo: ErrorInfo) => void
  children: React.ReactNode
}) {
  const router = useRouter()

  const matches =
    (isServer ?? router.isServer)
      ? router.stores.published.get()
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.published)

  return (
    <RouteBoundary
      resetKey={matches}
      onCatch={(error, errorInfo) => {
        if (isNotFound(error)) {
          props.onCatch?.(error, errorInfo)
        } else {
          throw error
        }
      }}
      errorComponent={({ error }) => {
        if (isNotFound(error)) {
          return props.fallback?.(error)
        } else {
          throw error
        }
      }}
    >
      {props.children}
    </RouteBoundary>
  )
}

export function DefaultGlobalNotFound() {
  return <p>Not Found</p>
}
