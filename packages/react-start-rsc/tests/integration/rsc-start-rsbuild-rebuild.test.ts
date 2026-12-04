/**
 * A second `build()` of one Rsbuild instance after a client module edit: the
 * served documents load the second build's client files and show the edit
 * (the RSC manifest rebuilds after Rspack's RSC ServerPlugin handoff).
 */
import { expect, test } from 'vitest'
import { waitForHydration } from './rsc-app'
import { openRscPage, startRscRsbuildPreviewServer } from './rsc-serial'

const index = (
  marker: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  const [count, setCount] = useState(0)
  return <button data-testid="page" onClick={() => setCount(count + 1)}>${marker} {count}</button>
}
`

test('the second build renders documents that load its own client files', async () => {
  const server = await startRscRsbuildPreviewServer({
    files: { 'src/routes/index.tsx': index('MARK_BEFORE') },
    rebuildWith: { 'src/routes/index.tsx': index('MARK_AFTER') },
  })
  const html = await (await fetch(new URL('/', server.url))).text()
  const named = [
    ...html.matchAll(/(?:src|href)="(\/[^"]+?\.(?:js|css))"/g),
  ].map((m) => m[1]!)
  expect(named.length).toBeGreaterThan(0)
  const missing: Array<string> = []
  for (const file of named) {
    const response = await fetch(new URL(file, server.url))
    if (!response.ok) {
      missing.push(file)
    }
  }
  expect(missing).toEqual([])
  const page = await openRscPage(server, '/')
  await waitForHydration(page)
  expect(await page.locator('[data-testid=page]').textContent()).toBe(
    'MARK_AFTER 0',
  )
})
