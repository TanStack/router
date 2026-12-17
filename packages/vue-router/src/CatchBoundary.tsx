import * as Vue from 'vue'
import { isPromise } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import { routerContext } from './routerContext'
import type { ErrorRouteComponent } from './route'
import type { ErrorComponentProps } from '@tanstack/router-core'

type CatchBoundaryProps = {
  getResetKey: () => unknown
  children?: Vue.VNode
  errorComponent?: ErrorRouteComponent | Vue.Component
  onCatch?: (error: unknown) => void
}

// Vue starts capture at the throwing component's parent. Evaluate the slot
// inside the boundary, but keep the fallback outside its own capture scope.
function BoundarySlot(_: unknown, { slots }: { slots: Vue.Slots }) {
  const children = slots.default!()
  return children.length === 1 ? children[0] : children
}

type BoundarySlots = { default?: () => Vue.VNodeChild }

export function boundaryChild(
  props: { children?: Vue.VNode },
  ctx?: { slots?: BoundarySlots },
) {
  const slots = ctx?.slots
  return slots?.default ? Vue.h(BoundarySlot, null, slots) : props.children
}

type BoundaryView = [
  resetKey: unknown,
  errorComponent: Vue.Component,
  onError?: (error: unknown) => boolean | void,
]
type BoundaryChild = Vue.VNode | null | undefined

const VueErrorBoundary = Vue.defineComponent({
  name: 'VueErrorBoundary',
  // Changing the handler alone must not invalidate a stable child.
  props: ['child', 'view'],
  setup(props: { child: BoundaryChild; view: BoundaryView }) {
    if (
      isServer ??
      Vue.inject(routerContext, null)?.isServer ??
      typeof document === 'undefined'
    ) {
      Vue.onErrorCaptured(
        (err) =>
          !isPromise(err) && props.view[2 /* onError */]?.(err) === false,
      )
      return () => props.child
    }
    const captured = Vue.shallowRef<ErrorComponentProps>()
    const reset = () => {
      captured.value = undefined
    }
    const Capture = {
      setup() {
        Vue.onErrorCaptured((err) => {
          if (isPromise(err)) {
            return false
          }
          if (props.view[2 /* onError */]?.(err) === false) {
            return
          }
          captured.value ??= { error: err, reset }
          return false
        })
        return () => props.child && Vue.cloneVNode(props.child)
      },
    }
    Vue.watch(() => props.view[0 /* resetKey */], reset)
    return () =>
      captured.value
        ? renderError(props.view[1 /* errorComponent */], captured.value)
        : Vue.h(Capture)
  },
})

export function renderBoundary(child: BoundaryChild, ...view: BoundaryView) {
  return Vue.h(VueErrorBoundary, { child, view })
}

export const renderError: (
  component: Vue.Component,
  props: ErrorComponentProps,
) => Vue.VNode =
  process.env.NODE_ENV !== 'production'
    ? (component, props) =>
        renderInNonRouteComponentContext(component, props, 'errorComponent')
    : Vue.h

export function CatchBoundary(
  props: CatchBoundaryProps,
  ctx?: { slots?: BoundarySlots },
) {
  return renderBoundary(
    boundaryChild(props, ctx),
    props.getResetKey(),
    props.errorComponent ?? ErrorComponent,
    (error) => {
      props.onCatch?.(error)
    },
  )
}
CatchBoundary.inheritAttrs = false
CatchBoundary.props = ['getResetKey', 'children', 'errorComponent', 'onCatch']

export const ErrorComponent = /* @__PURE__ */ Vue.defineComponent({
  name: 'ErrorComponent',
  props: {
    error: null as unknown as Vue.PropType<unknown>,
    reset: Function,
  },
  setup(props) {
    const show = Vue.ref(process.env.NODE_ENV !== 'production')

    const toggleShow = () => {
      show.value = !show.value
    }

    return () =>
      Vue.h('div', { style: { padding: '.5rem', maxWidth: '100%' } }, [
        Vue.h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: '.5rem' } },
          [
            Vue.h(
              'strong',
              { style: { fontSize: '1rem' } },
              'Something went wrong!',
            ),
            Vue.h(
              'button',
              {
                style: {
                  appearance: 'none',
                  fontSize: '.6em',
                  border: '1px solid currentColor',
                  padding: '.1rem .2rem',
                  fontWeight: 'bold',
                  borderRadius: '.25rem',
                },
                onClick: toggleShow,
              },
              show.value ? 'Hide Error' : 'Show Error',
            ),
          ],
        ),
        Vue.h('div', { style: { height: '.25rem' } }),
        show.value
          ? Vue.h('div', {}, [
              Vue.h(
                'pre',
                {
                  style: {
                    fontSize: '.7em',
                    border: '1px solid red',
                    borderRadius: '.25rem',
                    padding: '.3rem',
                    color: 'red',
                    overflow: 'auto',
                  },
                },
                [
                  (props.error as { message?: string } | null)?.message
                    ? Vue.h(
                        'code',
                        {},
                        (props.error as { message: string }).message,
                      )
                    : null,
                ],
              ),
            ])
          : null,
      ])
  },
})
