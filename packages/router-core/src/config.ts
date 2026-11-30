import type { SSROption } from './router'
import type { AnySerializationAdapter } from './ssr/serializer/transformer'

/** @internal */
export interface RouterConfigOptions<
  in out TSerializationAdapters,
  in out TDefaultSsr,
> {
  serializationAdapters?: TSerializationAdapters
  defaultSsr?: TDefaultSsr
}

/** @internal */
export interface RouterConfig<
  in out TSerializationAdapters,
  in out TDefaultSsr,
> {
  '~types': RouterConfigTypes<TSerializationAdapters, TDefaultSsr>
  serializationAdapters: TSerializationAdapters
  defaultSsr: TDefaultSsr | undefined
}

/** @internal */
export interface RouterConfigTypes<
  in out TSerializationAdapters,
  in out TDefaultSsr,
> {
  serializationAdapters: TSerializationAdapters
  defaultSsr: TDefaultSsr
}

// @internal
export const createRouterConfig = <
  const TSerializationAdapters extends ReadonlyArray<AnySerializationAdapter> =
    [],
  TDefaultSsr extends SSROption = SSROption,
>(
  options: RouterConfigOptions<TSerializationAdapters, TDefaultSsr>,
): RouterConfig<TSerializationAdapters, TDefaultSsr> => {
  return {
    serializationAdapters: options.serializationAdapters,
    defaultSsr: options.defaultSsr,
  } as RouterConfig<TSerializationAdapters, TDefaultSsr>
}

/** @internal */
export type AnyRouterConfig = RouterConfig<any, any>
