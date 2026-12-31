import * as Vue from 'vue'
import { useRouter } from './useRouter'
import type {
  AnyRouter,
  FromPathOption,
  NavigateOptions,
  RegisteredRouter,
  UseNavigateResult,
} from '@tanstack/router-core'

export function useNavigate<
  TRouter extends AnyRouter = RegisteredRouter,
  TDefaultFrom extends string = string,
>(_defaultOpts?: {
  from?: FromPathOption<TRouter, TDefaultFrom>
}): UseNavigateResult<TDefaultFrom> {
  const { navigate } = useRouter()

  return ((options: NavigateOptions) => {
    return navigate({ from: _defaultOpts?.from, ...options })
  }) as UseNavigateResult<TDefaultFrom>
}

// In a template, `<Navigate replace :reset-scroll="false" />` passes an empty
// string and a name with a hyphen. Vue only translates the props it knows.
const flag = { type: [Boolean, Object], default: undefined }

/** Navigates as soon as it is mounted, see `NavigateOptions` for its props. */
export const Navigate = /* @__PURE__ */ Vue.defineComponent({
  name: 'Navigate',
  inheritAttrs: false,
  props: {
    replace: flag,
    resetScroll: flag,
    hashScrollIntoView: flag,
    viewTransition: flag,
    ignoreBlocker: flag,
    reloadDocument: flag,
  },
  setup(props, { attrs }) {
    const { navigate } = useRouter()

    Vue.onMounted(() => {
      navigate({ ...props, ...attrs } as NavigateOptions)
    })

    return () => null
  },
}) as unknown as <
  TRouter extends AnyRouter = RegisteredRouter,
  const TFrom extends string = string,
  const TTo extends string | undefined = undefined,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  props: NavigateOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
) => null
