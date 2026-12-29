import * as React from 'react'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { ScriptOnce } from './ScriptOnce'

type SsrScrollRestorationState = {
  emitted: boolean
}

const ssrScrollRestorationContext =
  React.createContext<SsrScrollRestorationState | null>(null)

export function SsrScrollRestorationProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  if (!(isServer ?? router.isServer) || !router.options.scrollRestoration) {
    return children
  }

  return (
    <ssrScrollRestorationContext.Provider value={{ emitted: false }}>
      {children}
    </ssrScrollRestorationContext.Provider>
  )
}

export function ScrollRestoration() {
  const router = useRouter()
  const ssrState = React.useContext(ssrScrollRestorationContext)

  if (!(isServer ?? router.isServer) || !router.options.scrollRestoration) {
    return null
  }

  if (ssrState?.emitted) {
    return null
  }

  const script = getScrollRestorationScriptForRouter(router)

  if (!script) {
    return null
  }

  if (ssrState) {
    ssrState.emitted = true
  }

  return <ScriptOnce children={script} />
}
