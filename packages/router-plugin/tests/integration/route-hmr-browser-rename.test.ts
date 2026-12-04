import { test } from '../test'
/**
 * A route file renamed on a Vite dev server while the page shows another route: the page reloads with the new
 * route tree, without a failed request or update on the way, and the renamed route works.
 */

const index = `import { createFileRoute, useRouter } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  const router = useRouter()
  return <p>routes: {Object.keys(router.routesByPath).sort().join(' ')}</p>
}
`

const page = (path: string, label: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${path}')({ component: () => <p>${label}</p> })
`

test('vite: renaming a route file the page does not show reloads the page without a failed update', async ({
  expect,
  openRouteHmrPage,
}) => {
  const app = await openRouteHmrPage({
    files: {
      'routes/index.tsx': index,
      'routes/about.tsx': page('/about', 'about v1'),
    },
    ready: /routes: .*\/about/,
  })
  const renamed = await app.edit(
    { 'routes/about.tsx': null, 'routes/info.tsx': page('/info', 'info v1') },
    /routes: (?!.*\/about).*\/info/,
  )
  expect(renamed.errors).toEqual([])
  await app.evaluate(`window.__APP_ROUTER__.navigate({ to: '/info' })`)
  await app.page.waitForText('info v1', { selector: '#app' })
  const edited = await app.edit(
    { 'routes/info.tsx': page('/info', 'info v2') },
    'info v2',
  )
  expect(edited.errors).toEqual([])
})
