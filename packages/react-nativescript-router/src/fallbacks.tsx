import * as React from 'react'
import { useRouter } from '@tanstack/react-router/native'
import type { RouterRenderer } from '@tanstack/react-router/native'
import type {
  ErrorComponentProps,
  NotFoundRouteProps,
} from '@tanstack/router-core'

function getErrorText(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message
  }
  try {
    return String(error)
  } catch {
    return 'Unknown error'
  }
}

export function NativeScriptErrorComponent({
  error,
  reset,
}: ErrorComponentProps) {
  const router = useRouter()
  return React.createElement(
    'stacklayout',
    { padding: 24, verticalAlignment: 'middle' },
    React.createElement('label', {
      text: 'Something went wrong',
      fontSize: 20,
      fontWeight: 'bold',
    }),
    React.createElement('label', {
      text: getErrorText(error),
      textWrap: true,
      marginTop: 8,
      color: '#b91c1c',
    }),
    React.createElement('button', {
      text: 'Try again',
      onTap: () => {
        void router.invalidate()
        reset()
      },
      marginTop: 16,
    }),
  )
}

export function NativeScriptNotFoundComponent(_props: NotFoundRouteProps) {
  return React.createElement(
    'stacklayout',
    { padding: 24, verticalAlignment: 'middle' },
    React.createElement('label', {
      text: 'Not Found',
      fontSize: 20,
      fontWeight: 'bold',
    }),
  )
}

export const nativeScriptRouterRenderer: RouterRenderer = {
  errorComponent: NativeScriptErrorComponent,
  notFoundComponent: NativeScriptNotFoundComponent,
}
