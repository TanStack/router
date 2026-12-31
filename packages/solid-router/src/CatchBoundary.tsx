import * as Solid from 'solid-js'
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

        let isStale = false
        Solid.createEffect(() => {
          props.getResetKey()
          if (isStale) {
            reset()
          }
          isStale = true
        })

        const ErrorView = props.errorComponent ?? ErrorComponent
        // A lazy error component can suspend after the route enters its
        // error state. Keep that suspension here so it does not render the
        // route's pending fallback again.
        const view = () => (
          <Solid.Suspense>
            <ErrorView error={error} reset={reset} />
          </Solid.Suspense>
        )
        return process.env.NODE_ENV !== 'production'
          ? renderInNonRouteComponentContext(view, 'errorComponent')
          : view()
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
