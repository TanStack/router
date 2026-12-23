'use client'

import * as React from 'react'
import { wrapInNonRouteComponentContext } from './nonRouteComponentContext'
import type { ErrorComponentProps } from '@tanstack/router-core'
import type { ErrorRouteComponent } from './route'
import type { ErrorInfo } from 'react'

export class CatchBoundary extends React.Component<{
  getResetKey: () => unknown
  children: React.ReactNode
  errorComponent?: ErrorRouteComponent
  /** @internal Replaces `errorComponent`. Throws what a parent shows. */
  fallback?: (props: ErrorComponentProps<any>) => React.ReactNode
  onCatch?: (error: unknown, errorInfo: ErrorInfo) => void
}> {
  // Wrapping caught values keeps every possible thrown value truthy.
  state = { error: 0 } as { error: [unknown] | 0; resetKey?: unknown }

  static getDerivedStateFromProps(
    props: { getResetKey: () => unknown },
    state: { resetKey?: unknown; error: [unknown] | 0 },
  ) {
    const resetKey = props.getResetKey()

    return state.resetKey === resetKey ? null : { resetKey, error: 0 }
  }
  static getDerivedStateFromError(error: unknown) {
    return { error: [error] }
  }
  reset = () => {
    this.setState({ error: 0 })
  }
  componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    this.props.onCatch?.(error, errorInfo)
  }
  render() {
    const error = this.state.error
    if (error) {
      const { fallback, errorComponent } = this.props
      const props = { error: error[0], reset: this.reset }
      const element = fallback
        ? fallback(props)
        : React.createElement(errorComponent ?? ErrorComponent, props)

      return process.env.NODE_ENV !== 'production'
        ? wrapInNonRouteComponentContext(element, 'errorComponent')
        : element
    }

    return this.props.children
  }
}

export function ErrorComponent({ error }: { error: unknown }) {
  return (
    <details open={process.env.NODE_ENV !== 'production'}>
      <summary>Something went wrong!</summary>
      <pre>{(error as { message?: string } | null)?.message}</pre>
    </details>
  )
}
