import * as Solid from 'solid-js'
import { Dynamic } from 'solid-js/web'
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
  return (
    <Solid.ErrorBoundary
      fallback={(error, reset) => {
        props.onCatch?.(error)

        Solid.createEffect(
          Solid.on(props.getResetKey, () => reset(), { defer: true }),
        )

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
      {props.children}
    </Solid.ErrorBoundary>
  )
}

export function ErrorComponent(props: { error: Error }) {
  return (
    <details open={process.env.NODE_ENV !== 'production'}>
      <summary>Something went wrong!</summary>
      <pre>{props.error.message}</pre>
    </details>
  )
}
