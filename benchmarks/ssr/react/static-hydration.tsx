import assert from 'node:assert/strict'
import { Suspense, useId } from 'react'
import { renderToString } from 'react-dom/server'
import { Hydrate } from '@tanstack/react-start'
import { ssrBench } from '../bench'
import type { HydrationStrategy } from '@tanstack/react-start'

function InteractionMarker({ children }: { children: React.ReactNode }) {
  return (
    <div data-ts-hydrate-id={useId()} data-ts-hydrate-when="interaction">
      {children}
    </div>
  )
}

export function staticHydrationBench(name: string, when: HydrationStrategy) {
  const buttons = Array.from({ length: 12 }, (_, i) => (
    <button>Item {i}</button>
  ))
  // Isolate the generic renderer from the compiler-generated split ID prefix.
  const items = buttons.map((button, i) =>
    name === 'interaction' ? (
      <Hydrate key={i} when={when} split={false}>
        {button}
      </Hydrate>
    ) : (
      <Hydrate key={i} when={when}>
        {button}
      </Hydrate>
    ),
  )
  const Marker = name === 'interaction' ? InteractionMarker : 'div'
  const expected = renderToString(
    buttons.map((button, i) => (
      <Marker key={i}>
        <Suspense>{button}</Suspense>
      </Marker>
    )),
  )
  let html: string
  ssrBench(
    `ssr static ${name} boundaries (react)`,
    () => {
      html = renderToString(items)
    },
    {
      afterEach() {
        assert.equal(html, expected)
      },
    },
  )
}
