import { memo, Suspense, useLayoutEffect, useState } from 'react'
import {
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  lazyRouteComponent,
  useMatch,
} from '@tanstack/react-router'
import { clientUrl, initialSelection, readers, serverUrl } from '../fixture'
import type { ReactNode } from 'react'
import type { Diagnostics, Workload } from '../fixture'

function useParentTeam() {
  return useMatch({
    from: '/teams/$teamId',
    select: (match) => match.params.teamId,
  })
}

const teamApi = getRouteApi('/teams/$teamId')

function useBoundTeam() {
  return teamApi.useMatch({ select: (match) => match.params.teamId })
}

function useBoundDefaultTeam() {
  return teamApi.useMatch().params.teamId
}

function useNearestTeam() {
  return useMatch({ strict: false, select: (match) => match.params.teamId })
}

function useSelection() {
  return useMatch({
    strict: false,
    select: (match) => String(match.loaderData),
  })
}

export function createMatchView(
  diagnostics: Diagnostics,
  workload: Exclude<Workload, 'links'>,
  onShell?: () => void,
  onLeaf?: () => void,
) {
  const useTeam = {
    react: () => 'team-7',
    nearest: useNearestTeam,
    from: useParentTeam,
    bound: useBoundTeam,
    'bound-default': useBoundDefaultTeam,
    split: useParentTeam,
  }[workload]
  const useSelected =
    workload === 'react' ? () => initialSelection : useSelection
  function Document({ children }: { children: ReactNode }) {
    useLayoutEffect(() => {
      diagnostics.shell = true
      diagnostics.order.push('shell')
      onShell?.()
    }, [])
    return (
      <html lang="en">
        <head />
        <body>
          <button
            id="shell"
            onClick={() => {
              diagnostics.clicks++
              diagnostics.order.push('click')
            }}
          >
            Teams
          </button>
          {children}
          {workload !== 'react' && <Scripts />}
        </body>
      </html>
    )
  }

  const Reader = memo(function Reader({ compact }: { compact: boolean }) {
    const teamId = useTeam()
    if (diagnostics.countRenders) {
      diagnostics.renders++
    }
    return <span className={compact ? 'compact' : 'regular'}>{teamId}</span>
  })

  function Selection() {
    const selection = useSelected()
    return (
      <button
        id="selection"
        onClick={() => {
          diagnostics.selectionClicks++
          diagnostics.selection = selection
        }}
      >
        {selection}
      </button>
    )
  }

  // The siblings share a component type without remount keys.
  const List = memo(function List() {
    const [compact, setCompact] = useState(false)
    useLayoutEffect(() => {
      diagnostics.mounts++
      diagnostics.mounted = true
      diagnostics.order.push('leaf')
      onLeaf?.()
    }, [])
    return (
      <main id="hydration-content">
        <Selection />
        <button id="compact" onClick={() => setCompact(true)}>
          Compact
        </button>
        {Array.from({ length: readers }, (_, index) => (
          <Reader compact={compact} key={index} />
        ))}
      </main>
    )
  })
  return { Document, List }
}

export function reactOnly(view: ReturnType<typeof createMatchView>) {
  return (
    <view.Document>
      <Suspense>
        <view.List />
      </Suspense>
    </view.Document>
  )
}

export function createMatchRouter(
  server: boolean,
  diagnostics: Diagnostics,
  { Document, List }: ReturnType<typeof createMatchView>,
  turns?: number,
) {
  const root = createRootRoute({ shellComponent: Document })
  const team = createRoute({
    getParentRoute: () => root,
    path: '/teams/$teamId',
  })
  const component =
    turns !== undefined
      ? lazyRouteComponent(async () => {
          diagnostics.chunkLoads++
          diagnostics.order.push('import')
          // Hold the import across scheduler turns, not a wall-clock delay.
          for (let turn = 0; turn < turns; turn++) {
            await new Promise<void>((resolve) => setImmediate(resolve))
          }
          diagnostics.chunkReady = true
          diagnostics.order.push('release')
          return { default: List }
        })
      : List
  function child(section: 'items' | 'archive') {
    return createRoute({
      getParentRoute: () => team,
      path: `${section}/$itemId`,
      validateSearch: (search) => ({
        view: search.view === 'details' ? 'details' : 'summary',
      }),
      loaderDeps: ({ search }) => ({ view: search.view }),
      loader: ({ params, deps }) => {
        diagnostics.loaders++
        return `${section}:${params.itemId}:${deps.view}`
      },
      component,
    })
  }
  const items = child('items')
  const router = createRouter({
    routeTree: root.addChildren([team.addChildren([items, child('archive')])]),
    history: createMemoryHistory({
      initialEntries: [server ? serverUrl : clientUrl],
    }),
    isServer: server,
    defaultHashScrollIntoView: false,
    scrollRestoration: false,
  })
  return { router, preload: () => router.loadRouteChunk(items) }
}
