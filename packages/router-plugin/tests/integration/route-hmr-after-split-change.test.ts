/**
 * Route edits after the route file's split layout changed and changed back (SPEC J3.3): the modules an earlier
 * layout produced are no longer imported, and an edit of the file still applies in place.
 */
import { describe, expect, test } from 'vitest'
import { inPlace } from '../route-hmr-edit'
import { openRouteHmrPage } from '../serial'

const route = (
  text: string,
  exported = false,
  nosplit = false,
  written = false,
) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({${nosplit ? '\n  codeSplitGroupings: [],' : ''}
  component: Page,
})
${exported ? 'export ' : ''}function Page() {
  return <p data-probe="page">${text}</p>
}
${written ? "Page.displayName = 'Page'\n" : ''}`

describe('Vite dev: route edits after the split layout changed and changed back', () => {
  test('the component exported, then not: a text edit applies in place', async () => {
    const app = await openRouteHmrPage({
      files: { 'routes/index.tsx': route('text-v1') },
      ready: 'text-v1',
    })
    expect(app.splitOutputs()).toBeGreaterThan(0)
    // exporting the component makes plugin-react reload, as on main
    expect(
      (
        await app.edit(
          { 'routes/index.tsx': route('text-v2', true) },
          'text-v2',
        )
      ).errors,
    ).toEqual([])
    expect(
      await app.edit({ 'routes/index.tsx': route('text-v3') }, 'text-v3'),
    ).toEqual(inPlace)
    expect(
      await app.edit({ 'routes/index.tsx': route('text-v4') }, 'text-v4'),
    ).toEqual(inPlace)
  })

  test('the component unsplit, then split again: each edit applies in place', async () => {
    const app = await openRouteHmrPage({
      files: { 'routes/index.tsx': route('text-v1') },
      ready: 'text-v1',
    })
    expect(
      await app.edit(
        { 'routes/index.tsx': route('text-v2', false, true) },
        'text-v2',
      ),
    ).toEqual(inPlace)
    expect(
      await app.edit({ 'routes/index.tsx': route('text-v3') }, 'text-v3'),
    ).toEqual(inPlace)
    expect(
      await app.edit({ 'routes/index.tsx': route('text-v4') }, 'text-v4'),
    ).toEqual(inPlace)
  })

  test('the exported component written, then not: each edit applies in place', async () => {
    const app = await openRouteHmrPage({
      files: { 'routes/index.tsx': route('text-v1', true) },
      ready: 'text-v1',
    })
    expect(
      await app.edit(
        { 'routes/index.tsx': route('text-v2', true, false, true) },
        'text-v2',
      ),
    ).toEqual(inPlace)
    expect(
      await app.edit(
        { 'routes/index.tsx': route('text-v3', true, false, true) },
        'text-v3',
      ),
    ).toEqual(inPlace)
    expect(
      await app.edit({ 'routes/index.tsx': route('text-v4', true) }, 'text-v4'),
    ).toEqual(inPlace)
  })
})
