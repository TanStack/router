/**
 * The Rspack loader of asset queries (`x.server.ts?raw`, `logo.png?url`): a
 * pitch only, so a file is never read here, and never decoded on its way
 * through (it may be binary). A denied file's mock replaces it (an emitted
 * file's: empty); any other is left to its rules (the bytes handed in come
 * back). Static, as `compiler-loader.ts`.
 */
import { loaderImplOf } from './loader-registry'
import type { Rspack } from '@rsbuild/core'
import type { LoaderOptions } from './compiler-session'

export function pitch(
  this: Rspack.LoaderContext<LoaderOptions>,
): Promise<string | Buffer | undefined> | undefined {
  const none = Buffer.alloc(0)
  return loaderImplOf(this._compiler)?.(
    this,
    none,
    undefined,
    this.getOptions(),
  ).then((result) => (result.code === none ? undefined : result.code))
}
