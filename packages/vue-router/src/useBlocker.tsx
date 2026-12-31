import * as Vue from 'vue'
import { _blockNavigation, _idleBlocker } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import type {
  AnyRouter,
  BlockerResolver,
  LegacyBlockerFn,
  LegacyBlockerOpts,
  RegisteredRouter,
  ShouldBlockFn,
  UseBlockerOpts,
  _AnyBlockerOpts,
  _BlockerArgs,
} from '@tanstack/router-core'

export function useBlocker<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = false,
>(
  opts: UseBlockerOpts<TRouter, TWithResolver>,
): TWithResolver extends true ? Vue.Ref<BlockerResolver<TRouter>> : void

/**
 * @deprecated Use the shouldBlockFn property instead
 */
export function useBlocker(
  blockerFnOrOpts?: LegacyBlockerOpts,
): Vue.Ref<BlockerResolver>

/**
 * @deprecated Use the UseBlockerOpts object syntax instead
 */
export function useBlocker(
  blockerFn?: LegacyBlockerFn,
  condition?: boolean | any,
): Vue.Ref<BlockerResolver>

export function useBlocker(
  opts?: _AnyBlockerOpts,
  condition?: boolean | any,
): Vue.Ref<BlockerResolver> | void {
  const router = useRouter()
  const resolver = Vue.shallowRef<BlockerResolver>(_idleBlocker)
  let args: _BlockerArgs | undefined = [opts, condition]
  Vue.onBeforeUnmount(() => {
    args = undefined
  })

  // The server mounts nothing.
  Vue.onMounted(() => {
    Vue.watch(
      () => !!(opts as UseBlockerOpts | undefined)?.disabled,
      (disabled, _, onCleanup) => {
        if (!disabled) {
          onCleanup(
            _blockNavigation(
              router,
              () => args,
              (value) => {
                resolver.value = value
              },
            ),
          )
        }
      },
      { immediate: true },
    )
  })

  return resolver
}

export const Block = Vue.defineComponent({
  name: 'Block',
  props: {
    shouldBlockFn: Function as Vue.PropType<ShouldBlockFn<any>>,
    enableBeforeUnload: {
      type: [Boolean, Function] as Vue.PropType<boolean | (() => boolean)>,
      default: true,
    },
    disabled: Boolean,
    withResolver: Boolean,
    // Deprecated
    blockerFn: Function as Vue.PropType<LegacyBlockerFn>,
    condition: {
      type: [Boolean, Object] as Vue.PropType<any>,
      default: true,
    },
    // In a render function, children can also be a prop.
    children: null as unknown as Vue.PropType<any>,
  },
  setup(props, { slots }) {
    const resolver = useBlocker(props)
    return () => {
      const children = slots.default ?? props.children
      return typeof children === 'function'
        ? children(resolver.value)
        : children
    }
  },
}) as unknown as {
  <
    TRouter extends AnyRouter = RegisteredRouter,
    TWithResolver extends boolean = boolean,
  >(
    opts: PromptProps<TRouter, TWithResolver>,
  ): Vue.VNode
  /**
   *  @deprecated Use the UseBlockerOpts property instead
   */
  (opts: LegacyPromptProps): Vue.VNode
}

type LegacyPromptProps = LegacyBlockerOpts & {
  children?: Vue.VNode | ((params: BlockerResolver) => Vue.VNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: Vue.VNode | ((params: TParams) => Vue.VNode)
}
