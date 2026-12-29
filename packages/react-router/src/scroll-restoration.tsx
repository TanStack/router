import * as React from 'react'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { ScriptOnce } from './ScriptOnce'

type SsrScrollRestorationState = {
  emittedInHead: boolean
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
    <ssrScrollRestorationContext.Provider value={{ emittedInHead: false }}>
      {children}
    </ssrScrollRestorationContext.Provider>
  )
}

export function ScrollRestoration({
  placement = 'match',
}: {
  placement?: 'head' | 'match'
} = {}) {
  const router = useRouter()
  const ssrState = React.useContext(ssrScrollRestorationContext)

  if (!(isServer ?? router.isServer) || !router.options.scrollRestoration) {
    return null
  }

  if (placement === 'match' && ssrState?.emittedInHead) {
    return null
  }

  const script = getScrollRestorationScriptForRouter(router)

  if (!script) {
    return null
  }

  if (placement === 'head' && ssrState) {
    ssrState.emittedInHead = true
  }

  return <ScriptOnce children={script} />
}
