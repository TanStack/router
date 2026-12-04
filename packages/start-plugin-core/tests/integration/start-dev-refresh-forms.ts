/**
 * React Refresh keeps the state of components written in every form the
 * compiler rewrites (a capitalised and a lowercase route component, an env
 * factory's component, one under a type wrapper), and a Solid `<Hydrate>`
 * child with a `ref` and a reassigned capture shows an edit in place: the
 * scenario of the Vite (Oxc) and Rsbuild (SWC) rows.
 */
import { expect } from 'vitest'
import { reactApp } from './hydrate-dev-edits'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

const counter = (key: string, text: string) =>
  `const [n, setN] = useState(0)
  return <button data-k="${key}" onClick={() => setN(n + 1)}>{'${key} ${text} ' + n}</button>`

/** `text` in every component; the hooks stay the same. */
export const formsRoute = (
  text: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createClientOnlyFn } from '@tanstack/react-start'
import { useState } from 'react'
import type { FC } from 'react'
function Capital() {
  ${counter('capital', text)}
}
const Factory = createClientOnlyFn(() => {
  ${counter('factory', text)}
})
const Cast = createClientOnlyFn(() => {
  ${counter('cast', text)}
}) as FC
function page() {
  const [n, setN] = useState(0)
  return (
    <div>
      <button data-k="lower" onClick={() => setN(n + 1)}>{'lower ${text} ' + n}</button>
      <Capital />
      <Factory />
      <Cast />
    </div>
  )
}
export const Route = createFileRoute('/')({ ssr: false, component: page })
`

export const formsApp = {
  ...reactApp,
  'src/routes/index.tsx': formsRoute('v1'),
}

const KEYS = ['lower', 'capital', 'factory', 'cast']

/** Each component clicked twice, then the route file edited: each shows the edit with its count. */
export async function expectFormsKeepState(
  server: { edit: (files: Record<string, string>) => Promise<unknown> },
  browser: BrowserPage,
) {
  const texts = () =>
    browser.page.evaluate((keys) => {
      return keys.map(
        (k) => document.querySelector(`[data-k=${k}]`)?.textContent ?? '',
      )
    }, KEYS)
  await expect
    .poll(texts, { timeout: 10_000 })
    .toEqual(KEYS.map((k) => `${k} v1 0`))
  for (const k of KEYS) {
    await browser.page.locator(`[data-k=${k}]`).click()
    await browser.page.locator(`[data-k=${k}]`).click()
  }
  await expect
    .poll(texts, { timeout: 10_000 })
    .toEqual(KEYS.map((k) => `${k} v1 2`))
  await server.edit({ 'src/routes/index.tsx': formsRoute('v2') })
  await expect
    .poll(texts, { timeout: 10_000 })
    .toEqual(KEYS.map((k) => `${k} v2 2`))
  expect(browser.loads()).toBe(1)
  expect(browser.errors).toEqual([])
}

/** A Solid `<Hydrate>` child reading a `ref` and a capture its component reassigns; `text` in the child. */
export const solidRefWidgets = (
  text: string,
) => `import { Hydrate } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'
import { createSignal } from 'solid-js'
export function Widgets() {
  let label = 'capture'
  label = label + '!'
  let el: HTMLButtonElement | undefined
  const [n, setN] = createSignal(0)
  return (
    <section>
      <Hydrate when={interaction()}>
        <button ref={el} data-k="solid" onClick={() => setN(n() + 1)}>{label + ' ${text} ' + n() + ' ' + (el ? 'ref' : 'none')}</button>
      </Hydrate>
    </section>
  )
}
`

/** The child hydrates on a click, counts with its `ref` set, and shows an edit in place, `ref` and capture kept. */
export async function expectSolidRefCaptureEdits(
  server: { edit: (files: Record<string, string>) => Promise<unknown> },
  browser: BrowserPage,
) {
  const text = () =>
    browser.page.evaluate(
      () => document.querySelector('[data-k=solid]')?.textContent ?? '',
    )
  const button = browser.page.locator('[data-k=solid]')
  await button.hover()
  await button.click()
  await expect.poll(text, { timeout: 10_000 }).toBe('capture! v1 1 ref')
  await server.edit({ 'src/widgets.tsx': solidRefWidgets('v2') })
  // (solid-refresh outside `@refresh granular` may remount it, SPEC J3.2:
  // Vite does, Rsbuild keeps the count)
  await expect.poll(text, { timeout: 10_000 }).toMatch(/^capture! v2 [01] ref$/)
  await button.click()
  await expect.poll(text, { timeout: 10_000 }).toMatch(/^capture! v2 [12] ref$/)
  expect(browser.loads()).toBe(1)
  expect(browser.errors).toEqual([])
}
