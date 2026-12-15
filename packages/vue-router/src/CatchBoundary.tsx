import * as Vue from 'vue'
import { isPromise } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import type { ErrorRouteComponent } from './route'

type CatchBoundaryProps = {
  getResetKey: () => unknown
  children?: Vue.VNode
  errorComponent?: ErrorRouteComponent | Vue.Component
  onCatch?: (error: unknown) => void
}

function renderSlot(
  _: unknown,
  { slots }: { slots: { default?: () => Array<Vue.VNode> } },
) {
  const children = slots.default?.()
  return children?.length === 1 ? children[0] : children
}

const VueErrorBoundary = Vue.defineComponent({
  name: 'VueErrorBoundary',
  props: ['onError', 'resetKey', 'children', 'errorComponent'],
  setup(props, { slots }) {
    const error =
      (isServer ?? typeof window === 'undefined')
        ? undefined
        : Vue.shallowRef<[unknown] | 0>(0)

    Vue.onErrorCaptured((err: unknown) => {
      if (isPromise(err)) {
        return false
      }

      if (props.onError) {
        try {
          props.onError(err)
        } catch (rethrown) {
          if (rethrown === err) {
            return true
          }
          throw rethrown
        }
      }

      if (error) {
        error.value = [err]
      }
      return false
    })

    const renderChildren = () =>
      slots.default
        ? Vue.h(renderSlot, null, { default: slots.default })
        : props.children && Vue.cloneVNode(props.children as Vue.VNode)

    // Vue SSR captures errors but never re-renders the boundary.
    if (!error) {
      return renderChildren
    }
    const reset = () => {
      error.value = 0
    }
    Vue.watch(() => props.resetKey, reset)

    return () => {
      if (!error.value) {
        return renderChildren()
      }
      const errorComponent = props.errorComponent ?? ErrorComponent
      const errorProps = {
        error: error.value[0],
        reset,
      }

      return process.env.NODE_ENV !== 'production'
        ? renderInNonRouteComponentContext(
            errorComponent,
            errorProps,
            'errorComponent',
          )
        : Vue.h(errorComponent, errorProps)
    }
  },
})

export function CatchBoundary(
  props: CatchBoundaryProps,
  ctx?: { slots?: { default?: () => Array<Vue.VNode> } },
) {
  return Vue.h(
    VueErrorBoundary,
    {
      resetKey: props.getResetKey() as any,
      onError: props.onCatch,
      children: props.children,
      errorComponent: props.errorComponent,
    },
    ctx?.slots,
  )
}
CatchBoundary.inheritAttrs = false
CatchBoundary.props = ['getResetKey', 'children', 'errorComponent', 'onCatch']

export const ErrorComponent = Vue.defineComponent({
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
