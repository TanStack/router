// Where page code ends up in client builds, with or without side-effect hints:
// code bugs main had (oracle/KNOWN-BUGS.md). One app per bundler and hint.
import { afterAll, describe, expect, test } from 'vitest'
import { buildShared, buildSharedWithRsbuild, head } from '../build-harness'
import type { BuildResult } from '@tanstack/compiler-test-utils/build-harness'

describe('page code in client builds', () => {
  const controls = [
    {
      name: 'a const only a split component renders',
      file: 'local-const',
      route: `${head}const Card = () => <b>{'MARK_local_const_END'}</b>
function Page() {
  return <Card />
}
export const Route = createFileRoute('/local-const')({ component: Page })`,
      marker: 'MARK_local_const_END',
    },
  ]
  // Root routes are not split (R60, SPEC J2.7)
  const rootRoute = `import { createRootRoute, Outlet } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: () => <Outlet />,
  errorComponent: () => <p>{'MARK_root_error_END'}</p>,
  notFoundComponent: () => <p>{'MARK_root_not_found_END'}</p>,
})
`

  // main: a split chunk keeps exported declarations its option does not read
  // (SPEC J2.5)
  const unreadExport = {
    name: 'an exported helper the split option does not read',
    file: 'unread-export',
    route: `${head}export function helper() {
  return 'MARK_unread_export_END'
}
function Page() {
  return <p>page</p>
}
export const Route = createFileRoute('/unread-export')({ component: Page })`,
    marker: 'MARK_unread_export_END',
  }

  const cases = [...controls, unreadExport]
  const mountEntry = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export { routeTree }
const router = createRouter({ routeTree, history: createMemoryHistory() })
async function mountInto(path: string, element: HTMLElement) {
  const route = (router.routesByPath as Record<string, any>)[path]
  await route.options.component.preload?.()
  const root = createRoot(element)
  flushSync(() => root.render(createElement(route.options.component)))
}
export async function renderEach(paths: Array<string>) {
  const rendered: Record<string, string> = {}
  for (const path of paths) {
    const element = document.createElement('div')
    document.body.append(element)
    try {
      await mountInto(path, element)
      rendered[path] = element.innerHTML
    } catch (error) {
      rendered[path] = 'threw: ' + String(error)
    }
  }
  return rendered
}
`
  const files = {
    'routes/__root.tsx': rootRoute,
    ...Object.fromEntries(
      cases.map((row) => [`routes/${row.file}.tsx`, row.route]),
    ),
    'entry.ts': mountEntry,
  }

  describe.each(['vite', 'rspack', 'webpack', 'rsbuild'] as const)(
    '%s',
    (bundler) => {
      describe.each([
        { hint: 'without a sideEffects field', sideEffects: undefined },
        { hint: 'with "sideEffects": false', sideEffects: false },
      ])('$hint', ({ sideEffects }) => {
        let built: Promise<BuildResult> | undefined
        const app = () =>
          (built ??=
            bundler === 'rsbuild'
              ? buildSharedWithRsbuild({ sideEffects, files })
              : buildShared({ bundler, env: 'client', sideEffects, files }))
        afterAll(async () => {
          await (await built)?.dispose()
        })
        let renders: Promise<Record<string, string>> | undefined
        const rendered = async (file: string) => {
          renders ??= app().then(async (result) => {
            const paths = cases.map((row) => `/${row.file}`)
            const run = await result.run(
              `return await entry.renderEach(${JSON.stringify(paths)})`,
            )
            return run.result as Record<string, string>
          })
          return (await renders)[`/${file}`]
        }
        const outcome = async ({
          file,
          marker: mark,
        }: (typeof cases)[number]) => ({
          placement: (await app()).where(mark),
          rendersPage: (await rendered(file))?.includes(mark),
        })
        const lazyAndRendered = { placement: 'lazy', rendersPage: true }

        test.each(controls)('$name loads with its chunk', async (row) => {
          expect(await outcome(row)).toEqual(lazyAndRendered)
        })

        if (
          sideEffects === undefined &&
          (bundler === 'vite' || bundler === 'rspack')
        ) {
          test("a root route's components load with the route module", async () => {
            const built = await app()
            expect({
              errorComponent: built.where('MARK_root_error_END'),
              notFoundComponent: built.where('MARK_root_not_found_END'),
            }).toEqual({ errorComponent: 'eager', notFoundComponent: 'eager' })
          })
        }

        test(`${unreadExport.name} is not in its chunk`, async () => {
          expect((await app()).locate(unreadExport.marker).lazy).toEqual([])
        })
      })
    },
  )
})
