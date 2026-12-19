import * as Solid from 'solid-js'
import { isServer } from '@tanstack/router-core/isServer'
import { createDynamic } from 'solid-js/web'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import type { ErrorRouteComponent } from './route'

export function CatchBoundary(
  props: {
    getResetKey: () => unknown
    children: Solid.JSX.Element
    errorComponent?: ErrorRouteComponent
    onCatch?: (error: Error) => void
  } & Solid.ParentProps,
) {
  return renderBoundary(
    props,
    () => props.getResetKey,
    (error, reset) => {
      props.onCatch?.(error)
      return () =>
        createDynamic<ErrorRouteComponent>(
          () => props.errorComponent ?? ErrorComponent,
          { error, reset },
        )
    },
  )
}

export function renderBoundary(
  props: { children: Solid.JSX.Element },
  resetSource: () => () => unknown,
  capture: (error: Error, reset: () => void) => () => Solid.JSX.Element,
) {
  return (
    <Solid.ErrorBoundary
      fallback={(error, reset) => {
        // Classify and report the throw before a lazy fallback can suspend.
        const Fallback = capture(error, reset)

        if (!(isServer ?? typeof window === 'undefined')) {
          const getResetKey = resetSource()
          // Subscribe on the first run; only subsequent publications reset.
          Solid.createEffect<() => void>((retry) => {
            getResetKey()
            retry?.()
            return reset
          })
        }

        // Do not re-enter the route's pending fallback.
        if (process.env.NODE_ENV !== 'production') {
          return (
            <Solid.Suspense>
              {renderInNonRouteComponentContext(
                () => (
                  <Fallback />
                ),
                'errorComponent',
              )}
            </Solid.Suspense>
          )
        }
        return (
          <Solid.Suspense>
            <Fallback />
          </Solid.Suspense>
        )
      }}
    >
      {props.children}
    </Solid.ErrorBoundary>
  )
}

export function ErrorComponent({ error }: { error: Error }) {
  const [show, setShow] = Solid.createSignal(
    process.env.NODE_ENV !== 'production',
  )

  return (
    <div style={{ padding: '.5rem', 'max-width': '100%' }}>
      <div style={{ display: 'flex', 'align-items': 'center', gap: '.5rem' }}>
        <strong style={{ 'font-size': '1rem' }}>Something went wrong!</strong>
        <button
          style={{
            appearance: 'none',
            'font-size': '.6em',
            border: '1px solid currentColor',
            padding: '.1rem .2rem',
            'font-weight': 'bold',
            'border-radius': '.25rem',
          }}
          onClick={() => setShow((d) => !d)}
        >
          {show() ? 'Hide Error' : 'Show Error'}
        </button>
      </div>
      <div style={{ height: '.25rem' }} />
      {show() ? (
        <div>
          <pre
            style={{
              'font-size': '.7em',
              border: '1px solid red',
              'border-radius': '.25rem',
              padding: '.3rem',
              color: 'red',
              overflow: 'auto',
            }}
          >
            {error.message ? <code>{error.message}</code> : null}
          </pre>
        </div>
      ) : null}
    </div>
  )
}
