import { forwardRef } from 'react'
import { renderToString } from 'react-dom/server'
import {
  Link,
  RouterContextProvider,
  createLink,
  createMemoryHistory,
} from '@tanstack/react-router'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'
import { isServer } from '@tanstack/router-core/isServer'
import { LINK_COUNT, getSourceUrl } from '../cases'
import { createLinkRouter } from './workload'
import type { ComponentPropsWithoutRef } from 'react'

export const serverEnvironment: boolean | undefined = isServer

const ForwardedLink = createLink(
  forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<'a'>>((props, ref) => (
    <a {...props} ref={ref} />
  )),
)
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
      mode: false | 'intent' | 'inline' | 'hoisted',
    ) {
      const ItemLink = host === 'Link' ? Link : ForwardedLink
      const preload = mode === 'hoisted' ? hoisted : mode
      return renderToString(
        <RouterContextProvider router={router}>
          {items.map((params, index) => (
            <ItemLink
              key={index}
              to="/items/$itemId"
              params={params}
              preload={
                preload === 'inline'
                  ? preloadPlan({ code: idle(), data: hover() })
                  : preload
              }
            >
              {params.itemId}
            </ItemLink>
          ))}
        </RouterContextProvider>,
      )
    },
    teardown: history.destroy,
  }
}
