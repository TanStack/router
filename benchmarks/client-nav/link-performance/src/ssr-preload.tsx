import { forwardRef } from 'react'
import { renderToString } from 'react-dom/server'
import {
  Link,
  RouterContextProvider,
  createLink,
  createMemoryHistory,
} from '@tanstack/react-router'
import { Link as FutureLink, activeLink } from '@tanstack/react-router/future'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'
import { isServer } from '@tanstack/router-core/isServer'
import { LINK_COUNT, getSourceUrl } from '../cases'
import { activeVariant, createLinkRouter } from './workload'
import { renderScenario } from './ssr'
import type { LinkCaseId } from '../cases'
import type { ComponentPropsWithoutRef } from 'react'

export const serverEnvironment: boolean | undefined = isServer

const Anchor = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<'a'>>(
  (props, ref) => <a {...props} ref={ref} />,
)
const ForwardedLink = createLink(Anchor)
const active = activeLink({
  ariaCurrent: 'page',
  activeProps: { className: 'active' },
})
const future = {
  Link: FutureLink,
  active,
  variants: Array.from({ length: 5 }, (_, index) => {
    const { activeOptions, activeProps, inactiveProps } = activeVariant(index)
    return activeLink({
      ...activeOptions,
      ariaCurrent: 'page',
      activeProps: activeProps(),
      inactiveProps: inactiveProps(),
    })
  }),
}

export { renderScenario }

export function renderFutureScenario(
  caseId: LinkCaseId,
  stateIndex: number,
  verify = false,
) {
  return renderScenario(caseId, stateIndex, verify, future)
}

const hoisted = preloadPlan({ code: idle(), data: hover() })
const items = Array.from({ length: LINK_COUNT }, (_, index) => ({
  itemId: `item-${index % 40}`,
}))

export async function createPreloadPage() {
  const history = createMemoryHistory({
    initialEntries: [getSourceUrl('shared-params', 0)],
  })
  const router = createLinkRouter('shared-params', history, true)
  await router.load()

  return {
    render(
      host: 'Link' | 'createLink',
      mode: false | 'intent' | 'plain' | 'disabled' | 'inline' | 'hoisted',
    ) {
      const ItemLink = host === 'Link' ? Link : ForwardedLink
      const as = host === 'Link' ? 'a' : Anchor
      return renderToString(
        <RouterContextProvider router={router}>
          {mode === false || mode === 'intent'
            ? items.map((params, index) => (
                <ItemLink
                  key={index}
                  to="/items/$itemId"
                  params={params}
                  preload={mode}
                >
                  {params.itemId}
                </ItemLink>
              ))
            : items.map((params, index) => (
                <FutureLink
                  key={index}
                  as={as}
                  to="/items/$itemId"
                  params={params}
                  active={mode === 'plain' ? undefined : active}
                  preload={
                    mode === 'inline'
                      ? preloadPlan({ code: idle(), data: hover() })
                      : mode === 'hoisted' && hoisted
                  }
                >
                  {params.itemId}
                </FutureLink>
              ))}
        </RouterContextProvider>,
      )
    },
    teardown: history.destroy,
  }
}
