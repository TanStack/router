import assert from 'node:assert/strict'
import { Suspense } from 'react'
import { renderToString } from 'react-dom/server'
import { Hydrate } from '@tanstack/react-start'
import { ssrBench } from '../bench'
import type { HydrationStrategy } from '@tanstack/react-start'

export function staticHydrationBench(name: string, when: HydrationStrategy) {
  const buttons = Array.from({ length: 12 }, (_, i) => (
    <button>Item {i}</button>
  ))
  const items = buttons.map((button, i) => (
    <Hydrate key={i} when={when}>
      {button}
    </Hydrate>
  ))
  const expected = renderToString(
    buttons.map((button, i) => (
      <div key={i}>
        <Suspense>{button}</Suspense>
      </div>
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
