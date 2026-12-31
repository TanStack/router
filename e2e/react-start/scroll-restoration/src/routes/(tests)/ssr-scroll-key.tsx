import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { ScrollBlock } from '../-components/scroll-block'

export const Route = createFileRoute('/(tests)/ssr-scroll-key')({
  component: Component,
})

function Component() {
  return (
    <div className="p-2">
      <h3>ssr-scroll-key</h3>
      <ClientOnly>
        <span data-testid="ssr-scroll-key-hydrated" hidden />
      </ClientOnly>
      <div
        id="ssr-scroll-key-nested"
        data-scroll-restoration-id="ssr-scroll-key-nested"
        data-testid="ssr-scroll-key-nested"
        className="h-24 overflow-auto rounded border p-2"
      >
        {Array.from({ length: 20 }).map((_, i) => (
          <div key={i}>Nested SSR row {i}</div>
        ))}
      </div>
      <ScrollBlock />
    </div>
  )
}
