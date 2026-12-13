import * as Solid from 'solid-js'
import { isServer } from '@tanstack/router-core/isServer'
import { Dynamic } from 'solid-js/web'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import { routerContext } from './routerContext'
import { SsrBoundaryError, normalizeError } from './ssrBoundaryErrors'
import type { ErrorRouteComponent } from './route'

export function CatchBoundary(
  props: {
    getResetKey: () => unknown
    children: Solid.JSX.Element
    errorComponent?: ErrorRouteComponent
    onCatch?: (error: Error) => void
  } & Solid.ParentProps,
) {
  return (
    <Solid.ErrorBoundary
      fallback={(caught, reset) => {
        let error = caught
        if (isServer ?? typeof window === 'undefined') {
          if (caught instanceof SsrBoundaryError) {
            error = caught.original
          }
          props.onCatch?.(error)
          // Forwarding boundaries rethrow from onCatch. Keep the source
          // available until the boundary that actually handles the error.
          if (caught instanceof SsrBoundaryError) {
            caught.handled()
          }
        } else {
          // Only a serialized loader failure has a source match. A render
          // error can have exactly the same name and message.
          if (Solid.sharedConfig.context && Array.isArray(caught)) {
            const [index, id] = caught
            const router = Solid.useContext(routerContext)
            const match = router.stores.matches.get()[index]
            error = normalizeError(
              match && match.id === id && match.status === 'error'
                ? match.error
                : undefined,
            )
          }
          props.onCatch?.(error)
          Solid.createEffect(
            Solid.on(props.getResetKey, () => reset(), { defer: true }),
          )
        }

        // A lazy error component can suspend after the route enters its
        // error state. Keep that suspension here so it does not render the
        // route's pending fallback again.
        if (process.env.NODE_ENV !== 'production') {
          return (
            <Solid.Suspense>
              {renderInNonRouteComponentContext(
                () => (
                  <Dynamic
                    component={props.errorComponent ?? ErrorComponent}
                    error={error}
                    reset={reset}
                  />
                ),
                'errorComponent',
              )}
            </Solid.Suspense>
          )
        }

        return (
          <Solid.Suspense>
            <Dynamic
              component={props.errorComponent ?? ErrorComponent}
              error={error}
              reset={reset}
            />
          </Solid.Suspense>
        )
      }}
    >
      {(isServer ?? typeof window === 'undefined')
        ? Solid.catchError(
            () => props.children,
            (error) => {
              const request = Solid.useContext(routerContext)?.serverSsr
              if (!request || error instanceof SsrBoundaryError) {
                throw error
              }
              throw new SsrBoundaryError(error, request)
            },
          )
        : props.children}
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
