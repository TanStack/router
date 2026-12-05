import * as Solid from 'solid-js'
import {
  composeSsrBodyScripts,
  getSsrBodyScriptParts,
  replaceEqualDeep,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset } from './Asset'
import { useRouter } from './useRouter'
import type { RouterManagedTag } from '@tanstack/router-core'

/**
 * During streaming SSR, `<Scripts>` marks where late hydration scripts may
 * begin to be inserted.
 */
export const Scripts = () => {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce

  if (isServer ?? router.isServer) {
    const tags = composeSsrBodyScripts(
      getSsrBodyScriptParts(
        router.stores.matches.get(),
        router.ssr?.manifest,
        nonce,
      ),
      router.serverSsr?.takeInitialHydrationScriptTags(),
    )
    return <Solid.For each={tags}>{(asset) => <Asset {...asset} />}</Solid.For>
  }

  const scripts = Solid.createMemo(
    (previous: Array<RouterManagedTag> | undefined) => {
      const next = getSsrBodyScriptParts(
        router.stores.matches.get(),
        router.ssr?.manifest,
        nonce,
      ).flat()
      return previous ? replaceEqualDeep(previous, next) : next
    },
  )

  return (
    <Solid.For each={scripts()}>{(asset) => <Asset {...asset} />}</Solid.For>
  )
}
