import * as Solid from 'solid-js'
import { _blockNavigation, _idleBlocker } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import type {
  AnyRouter,
  BlockerResolver,
  LegacyBlockerFn,
  LegacyBlockerOpts,
  RegisteredRouter,
  UseBlockerOpts,
  _AnyBlockerOpts,
  _BlockerArgs,
} from '@tanstack/router-core'
import type { SolidNode } from './route'

export function useBlocker<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = false,
>(
  opts: UseBlockerOpts<TRouter, TWithResolver>,
): TWithResolver extends true ? Solid.Accessor<BlockerResolver<TRouter>> : void

/**
 * @deprecated Use the shouldBlockFn property instead
 */
export function useBlocker(
  blockerFnOrOpts?: LegacyBlockerOpts,
): Solid.Accessor<BlockerResolver>

/**
 * @deprecated Use the UseBlockerOpts object syntax instead
 */
export function useBlocker(
  blockerFn?: LegacyBlockerFn,
  condition?: boolean | any,
): Solid.Accessor<BlockerResolver>

export function useBlocker(
  opts?: _AnyBlockerOpts,
  condition?: boolean | any,
): Solid.Accessor<BlockerResolver> | void {
  const router = useRouter()
  const [resolver, setResolver] =
    Solid.createSignal<BlockerResolver>(_idleBlocker)
  const isDisabled = Solid.createMemo(
    () => !!(opts as UseBlockerOpts | undefined)?.disabled,
  )

  let args: _BlockerArgs | undefined
  Solid.createEffect(() => {
    args = [opts, condition]
    Solid.onCleanup(() => {
      args = undefined
    })
    if (!isDisabled()) {
      Solid.onCleanup(_blockNavigation(router, () => args, setResolver))
    }
  })

  return resolver
}

// Solid's transform for development does not support overloads of a function.
export const Block: {
  <
    TRouter extends AnyRouter = RegisteredRouter,
    TWithResolver extends boolean = boolean,
  >(
    opts: PromptProps<TRouter, TWithResolver>,
  ): SolidNode
  /**
   *  @deprecated Use the UseBlockerOpts property instead
   */
  (opts: LegacyPromptProps): SolidNode
} = function Block(opts: PromptProps | LegacyPromptProps): SolidNode {
  const resolver = useBlocker(opts as LegacyBlockerOpts)
  return Solid.createMemo(() => {
    const child = opts.children
    return typeof child === 'function' ? child(resolver() as any) : child
  }) as unknown as SolidNode
}

type LegacyPromptProps = LegacyBlockerOpts & {
  children?: SolidNode | ((params: BlockerResolver) => SolidNode)
}

type PromptProps<
  TRouter extends AnyRouter = RegisteredRouter,
  TWithResolver extends boolean = boolean,
  TParams = TWithResolver extends true ? BlockerResolver<TRouter> : void,
> = UseBlockerOpts<TRouter, TWithResolver> & {
  children?: SolidNode | ((params: TParams) => SolidNode)
}
