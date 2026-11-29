/**
 * The server-fn reach gate (#7943): an RSC app whose server fns only client
 * code calls, through the public counter (a `'use client'` component a
 * server component renders) and the client-only positions of
 * `client-only-reach-app.ts`. Used by the rsc-reach-* files.
 */
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { expect } from 'vitest'
import { visit, waitForHydration } from './rsc-app'
import {
  clickOutcome,
  clientOnlyPositions,
  clientOnlyReachFiles,
} from './client-only-reach-app'
import type { ClickOutcome } from './client-only-reach-app'
import type { Page } from '@tanstack/compiler-test-utils/test'

/** The public #7943 counter (`G4RDS/tanstack-router-7943-repro`'s shape). */
export const publicCounterFiles = {
  'src/client-ref/update.ts': `import { createServerFn } from '@tanstack/react-start'
export const update = createServerFn({ method: 'POST' }).handler(() => 'MARK_COUNTER')
`,
  'src/client-ref/Counter.tsx': `'use client'
import { useState } from 'react'
import { update } from './update'
export function Counter() {
  const [result, setResult] = useState('')
  return (
    <button data-testid="counter" onClick={() => update().then(setResult, (error) => setResult('error ' + error))}>
      counter {result}
    </button>
  )
}
`,
  'src/client-ref/page.tsx': `import { createServerFn } from '@tanstack/react-start'
import { renderServerComponent } from '@tanstack/react-start/rsc'
import { Counter } from './Counter'
export const getPage = createServerFn().handler(() => renderServerComponent(<div>server <Counter /></div>))
`,
  'src/routes/client-ref.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { getPage } from '../client-ref/page'
export const Route = createFileRoute('/client-ref')({
  loader: async () => ({ tree: await getPage() }),
  component: Page,
})
function Page() {
  return <main>{Route.useLoaderData().tree}</main>
}
`,
}
export const reachFiles = {
  ...publicCounterFiles,
  ...clientOnlyReachFiles,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <main>index</main> })
`,
}

const serverFnFiles: Record<string, string> = {
  counter: 'src/client-ref/update.ts',
  ...Object.fromEntries(
    clientOnlyPositions.map(({ name }) => [name, `src/client-only/${name}.ts`]),
  ),
}

export function marker(name: string, edited = false): string {
  return `MARK_${name.toUpperCase()}${edited ? '_EDITED' : ''}`
}

/** A real edit of every server fn: each answers `marker(name, true)`. */
export function editedReach(): Record<string, string> {
  const edits: Record<string, string> = {}
  for (const [name, file] of Object.entries(serverFnFiles)) {
    const code = (reachFiles as Record<string, string>)[file]!
    const edited = code.replace(`'${marker(name)}'`, `'${marker(name, true)}'`)
    if (edited === code) {
      throw new Error(`${file} does not answer ${marker(name)}`)
    }
    edits[file] = edited
  }
  return edits
}

const buttons = [...clientOnlyPositions.map(({ name }) => name), 'counter']

/** Every button's click outcome by test id, each in a page of its own. */
export async function everyOutcome(server: {
  url?: string
}): Promise<Record<string, ClickOutcome | Error>> {
  const outcomes: Record<string, ClickOutcome | Error> = {}
  for (const name of buttons) {
    const opened = await openPage('about:blank')
    try {
      outcomes[name] = await clickOutcome(opened.page, server, name).catch(
        (error: Error) => error,
      )
    } finally {
      await opened.close()
    }
  }
  return outcomes
}

export const answer = (name: string, edited = false): ClickOutcome => ({
  status: 200,
  text: `${name} ${marker(name, edited)}`,
})

/** The reach gate after a fresh start, a restart and a real edit. */
export async function expectReachHistory(
  server: { url?: string; edit: (files: Record<string, string>) => unknown },
  restart: () => Promise<typeof server>,
) {
  const answers = (edited?: boolean) =>
    Object.fromEntries(buttons.map((name) => [name, answer(name, edited)]))
  expect.soft(await everyOutcome(server), 'a fresh start').toEqual(answers())
  server = await restart()
  expect.soft(await everyOutcome(server), 'after a restart').toEqual(answers())
  await server.edit(editedReach())
  expect
    .soft(await everyOutcome(server), 'after an edit of every server fn')
    .toEqual(answers(true))
}

export const reachPositions = clientOnlyPositions

export const counterTest =
  "a server fn only a 'use client' component of a server component imports answers (#7943)"

/** Server fns only server code calls, next to one the client calls. */
export const privateFnFiles = {
  'src/private/internal.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_INTERNAL')
`,
  'src/private/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { internal } from './internal'
const sameFile = createServerFn().handler(() => 'MARK_SAME_FILE')
export const greet = createServerFn().handler(async () => 'MARK_GREET:' + (await internal()) + ':' + (await sameFile()))
export const urls = createServerFn().handler(() => ({ internal: internal.url, sameFile: sameFile.url }))
`,
  'src/routes/private.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { greet, urls } from '../private/fns'
export const Route = createFileRoute('/private')({
  loader: async () => ({ label: await greet(), urls: await urls() }),
  component: Page,
})
if (typeof window !== 'undefined') {
  // The public caller supplies the real request envelope; only its URL
  // changes (no id parsing: the server decides by the id in the URL).
  ;(window as any).callUrl = async (url: string) => {
    let outcome: { ok: boolean; value: string } | undefined
    let error: string | undefined
    try {
      const value: unknown = await greet({ fetch: async (_input, init) => {
        const response = await fetch(url, init)
        outcome = { ok: response.ok, value: await response.clone().text() }
        return response
      } } as any)
      if (value instanceof Error) { error = String(value) }
    } catch (thrown) {
      if (!outcome) { throw thrown }
      error = String(thrown)
    }
    return { ...outcome, error }
  }
}
function Page() {
  const data = Route.useLoaderData()
  return (
    <main>
      <p data-testid="label">label {data.label}</p>
      <p data-testid="urls">{JSON.stringify({ greet: greet.url, ...data.urls })}</p>
    </main>
  )
}
`,
}

/** `greet` answers the browser by its URL, `internal` and `sameFile` are refused. */
export async function expectOnlyClientCalledFnsCallable(
  page: Page,
  server: { url?: string },
) {
  await visit(page, server, '/private')
  await page
    .locator('[data-testid=label]', {
      hasText: /label MARK_GREET:MARK_INTERNAL/,
    })
    .waitFor()
  await waitForHydration(page)
  const urls = JSON.parse(
    (await page.locator('[data-testid=urls]').textContent())!,
  ) as {
    greet: string
    internal: string
    sameFile: string
  }
  expect(typeof urls.internal).toBe('string')
  expect(typeof urls.sameFile).toBe('string')
  const call = (url: string) =>
    page.evaluate(
      (functionUrl) => (window as any).callUrl(functionUrl),
      url,
    ) as Promise<{ ok?: boolean; value?: string; error?: string }>
  // the same envelope reaches an exposed function: not a malformed request
  expect(await call(urls.greet)).toMatchObject({
    ok: true,
    value: expect.stringContaining('MARK_GREET:MARK_INTERNAL'),
  })
  const refused = await call(urls.internal)
  expect(refused.ok).toBe(false)
  expect(refused.value ?? '').not.toContain('MARK_INTERNAL')
  const refusedSameFile = await call(urls.sameFile)
  expect(refusedSameFile.ok).toBe(false)
  expect(refusedSameFile.value ?? '').not.toContain('MARK_SAME_FILE')
}
