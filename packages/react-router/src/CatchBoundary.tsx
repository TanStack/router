'use client'

import * as React from 'react'
import { wrapInNonRouteComponentContext } from './nonRouteComponentContext'
import type { ErrorRouteComponent } from './route'
import type { ErrorInfo } from 'react'

type BoundaryState = { error: [unknown] | 0; resetKey?: unknown }

class Boundary<TKey> extends React.Component<
  TKey & {
    children: React.ReactNode
    errorComponent?: ErrorRouteComponent
    onCatch?: (error: unknown, errorInfo: ErrorInfo) => void
  }
> {
  // Wrapping caught values keeps every possible thrown value truthy.
  state: BoundaryState = { error: 0 }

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
      const element = React.createElement(
        this.props.errorComponent ?? ErrorComponent,
        {
          error: error[0],
          reset: this.reset,
        },
      )

      return process.env.NODE_ENV !== 'production'
        ? wrapInNonRouteComponentContext(element, 'errorComponent')
        : element
    }

    return this.props.children
  }
}

function resetState(resetKey: unknown, state: BoundaryState) {
  return state.resetKey === resetKey ? null : { resetKey, error: 0 }
}

export class RouteBoundary extends Boundary<{ resetKey: unknown }> {
  static getDerivedStateFromProps(
    props: { resetKey: unknown },
    state: BoundaryState,
  ) {
    return resetState(props.resetKey, state)
  }
}

export class CatchBoundary extends Boundary<{ getResetKey: () => unknown }> {
  static getDerivedStateFromProps(
    props: { getResetKey: () => unknown },
    state: BoundaryState,
  ) {
    return resetState(props.getResetKey(), state)
  }
}

export function ErrorComponent({ error }: { error: unknown }) {
  const [show, setShow] = React.useState(process.env.NODE_ENV !== 'production')

  return (
    <div style={{ padding: '.5rem', maxWidth: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
        <strong style={{ fontSize: '1rem' }}>Something went wrong!</strong>
        <button
          style={{
            appearance: 'none',
            fontSize: '.6em',
            border: '1px solid currentColor',
            padding: '.1rem .2rem',
            fontWeight: 'bold',
            borderRadius: '.25rem',
          }}
          onClick={() => setShow((d) => !d)}
        >
          {show ? 'Hide Error' : 'Show Error'}
        </button>
      </div>
      <div style={{ height: '.25rem' }} />
      {show ? (
        <div>
          <pre
            style={{
              fontSize: '.7em',
              border: '1px solid red',
              borderRadius: '.25rem',
              padding: '.3rem',
              color: 'red',
              overflow: 'auto',
            }}
          >
            {(error as { message?: string } | null)?.message ? (
              <code>{(error as { message: string }).message}</code>
            ) : null}
          </pre>
        </div>
      ) : null}
    </div>
  )
}
