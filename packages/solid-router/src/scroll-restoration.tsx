import { sharedConfig } from 'solid-js'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { ScriptOnce } from './ScriptOnce'
import type { AnyRouter } from '@tanstack/router-core'
import type { JSX } from 'solid-js'

const ssrHeadScrollEmitted = new WeakSet<AnyRouter>()

export function resetSsrScrollRestoration(router: AnyRouter) {
  ssrHeadScrollEmitted.delete(router)
}

export function renderSsrScrollRestoration(
  router: AnyRouter,
  placement: 'head' | 'match',
): JSX.Element {
  if (!(isServer ?? router.isServer) || !router.options.scrollRestoration) {
    return null
  }

  if (placement === 'match' && ssrHeadScrollEmitted.has(router)) {
    return null
  }

  const script = getScrollRestorationScriptForRouter(router)
  if (!script) {
    return null
  }

  if (placement === 'head') {
    ssrHeadScrollEmitted.add(router)
  }

  // Render without creating a Solid component or advancing hydration keys so
  // emitting the self-removing script before content never shifts client data-hk.
  const context = sharedConfig.context as
    | (NonNullable<typeof sharedConfig.context> & { noHydrate?: boolean })
    | undefined
  const prevNoHydrate = context?.noHydrate
  if (context) {
    context.noHydrate = true
  }
  try {
    return (
      <script
        nonce={router.options.ssr?.nonce}
        class="$tsr"
        innerHTML={script + ';document.currentScript.remove()'}
      />
    )
  } finally {
    if (context) {
      context.noHydrate = prevNoHydrate
    }
  }
}

export function ScrollRestoration() {
  const router = useRouter()
  const script = getScrollRestorationScriptForRouter(router)

  if (!script) {
    return null
  }

  return <ScriptOnce children={script} />
}
