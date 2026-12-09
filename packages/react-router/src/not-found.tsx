import * as React from 'react'
import { isNotFound } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useSelector } from '@tanstack/react-store'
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

  const pathname =
    (isServer ?? router.isServer)
      ? router.stores.location.get().pathname
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.location, (location) => location.pathname)
  const status =
    (isServer ?? router.isServer)
      ? router.stores.status.get()
      : // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
        useSelector(router.stores.status)
  const resetKey = `${pathname}\0${status}`

  return (
    <CatchBoundary
      getResetKey={() => resetKey}
      onCatch={(error, errorInfo) => {
        if (!isNotFound(error)) {
          throw error
        }
        props.onCatch?.(error, errorInfo)
      }}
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
