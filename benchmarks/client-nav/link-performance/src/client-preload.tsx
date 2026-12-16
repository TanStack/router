import { Link, RouterContextProvider } from '@tanstack/react-router'
import { hover, idle } from '@tanstack/react-router/triggers'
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

export function mountPreloadLinks(
  container: HTMLElement,
  history: RouterHistory,
  mode: 'disabled' | 'hoisted' | 'inline' | 'changed',
): { router: LinkRouter; render: (pass: number) => void; unmount: () => void } {
  const router = createLinkRouter('shared-params', history, false)
  const root = createRoot(container)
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
                    : plan(timeout)
              }
              data-pass={pass}
            >
              {params.itemId}
            </Link>
          ))}
        </RouterContextProvider>,
      )
    })
  }
  render(0)
  return { router, render, unmount: () => root.unmount() }
}
