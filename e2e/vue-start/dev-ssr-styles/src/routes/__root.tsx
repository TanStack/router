import {
  Body,
  HeadContent,
  Html,
  Scripts,
  createRootRoute,
} from '@tanstack/vue-router'
import type { Slots } from 'vue'
import '~/styles/app.css'

export const Route = createRootRoute({
  shellComponent: RootDocument,
})

function RootDocument(_: unknown, { slots }: { slots: Slots }) {
  return (
    <Html>
      <head>
        <HeadContent />
      </head>
      <Body>
        {slots.default?.()}
        <Scripts />
      </Body>
    </Html>
  )
}
