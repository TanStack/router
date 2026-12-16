import { Link, RouterContextProvider } from '@tanstack/react-router'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'
import { isServer } from '@tanstack/router-core/isServer'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { LINK_COUNT } from '../cases'
import { createLinkRouter } from './workload'
import type { LinkRouter } from './workload'
import type { RouterHistory } from '@tanstack/history'

export const serverEnvironment: boolean | undefined = isServer

const items = Array.from({ length: LINK_COUNT }, (_, index) => ({
  itemId: `item-${index % 40}`,
}))

function plan(timeout: number) {
  return { code: idle({ timeout }), data: hover({ delay: 50 }) }
}
const hoisted = plan(1000)
const prepared = preloadPlan(hoisted)

export function mountPreloadLinks(
  container: HTMLElement,
  history: RouterHistory,
  mode: 'disabled' | 'hoisted' | 'prepared' | 'inline' | 'changed',
  parentOnly: boolean,
): {
  router: LinkRouter
  render: (pass: number) => void
  unmount: () => void
  getLinkRenders: () => number
} {
  const router = createLinkRouter('shared-params', history, false)
  const root = createRoot(container)
  let linkRenders = 0
  const child = () => {
    linkRenders++
    return 'item'
  }
  function render(pass: number) {
    const timeout = mode === 'changed' && pass ? 2000 : 1000
    flushSync(() => {
      root.render(
        <RouterContextProvider router={router}>
          {items.map((params, index) => (
            <Link
              key={index}
              to="/items/$itemId"
              params={params}
              preload={
                mode === 'disabled'
                  ? false
                  : mode === 'hoisted'
                    ? hoisted
                    : mode === 'prepared'
                      ? prepared
                      : plan(timeout)
              }
              data-pass={parentOnly ? undefined : pass}
            >
              {parentOnly ? child : params.itemId}
            </Link>
          ))}
        </RouterContextProvider>,
      )
    })
  }
  render(0)
  return {
    router,
    render,
    unmount: () => root.unmount(),
    getLinkRenders: () => linkRenders,
  }
}
