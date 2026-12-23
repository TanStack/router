import { startTransition } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { RouterProvider, createControlledPromise } from '@tanstack/react-router'
import { RouterClient, hydrate } from '@tanstack/react-router/ssr/client'
import { isServer } from '@tanstack/router-core/isServer'
import { createDiagnostics, hashLinkCount } from '../fixture'
import { createFixtureRouter } from './app'
import { createMatchRouter, createMatchView, reactOnly } from './matches'
import type { AnyRouteMatch, AnyRouter } from '@tanstack/react-router'
import type { Update, Workload } from '../fixture'

export const serverEnvironment = isServer
let router: AnyRouter | undefined
let root: ReturnType<typeof hydrateRoot> | undefined
export let leaf: Promise<void> | undefined
let diagnostics = createDiagnostics()
const errors: Array<string> = []

export async function start(
  countRenders: boolean,
  workload: Workload,
  shell: boolean,
  turns: number | 'cached',
) {
  if (router || root) {
    throw new Error('A hydration sample must use a fresh client realm')
  }
  diagnostics = createDiagnostics(countRenders)
  let resolveHydrated!: () => void
  let rejectHydrated!: (error: unknown) => void
  const hydrated = new Promise<void>((resolve, reject) => {
    resolveHydrated = resolve
    rejectHydrated = reject
  })
  const pendingLeaf = shell ? createControlledPromise<void>() : undefined
  leaf = pendingLeaf
  const view =
    workload === 'links'
      ? undefined
      : createMatchView(
          diagnostics,
          workload,
          shell ? resolveHydrated : undefined,
          pendingLeaf?.resolve ?? resolveHydrated,
        )
  if (workload !== 'react') {
    if (!window.$_TSR?.router) {
      throw new Error('Missing SSR hydration payload')
    }
    if (view) {
      const fixture = createMatchRouter(
        false,
        diagnostics,
        view,
        workload === 'split' ? (turns === 'cached' ? 0 : turns) : undefined,
      )
      router = fixture.router
      if (turns === 'cached') {
        await fixture.preload()
        if (!diagnostics.chunkReady) {
          throw new Error('Expected the component to load before hydration')
        }
      }
    } else {
      router = createFixtureRouter(false, diagnostics, resolveHydrated)
      // Preserve the mixed-Link series' original direct restoration path.
      await hydrate(router)
      window.$_TSR.h()
    }
  }
  startTransition(() => {
    root = hydrateRoot(
      document,
      !router ? (
        reactOnly(view!)
      ) : workload === 'links' ? (
        <RouterProvider router={router} />
      ) : (
        <RouterClient router={router} />
      ),
      {
        onRecoverableError: onError,
        onUncaughtError: onError,
        onCaughtError: onError,
      },
    )
  })
  await hydrated

  function onError(error: unknown) {
    errors.push(String(error))
    if (pendingLeaf && diagnostics.shell) {
      pendingLeaf.reject(error)
    } else {
      rejectHydrated(error)
    }
  }
}

export async function update(change: Update) {
  if (change === 'render') {
    document.getElementById('compact')!.click()
    return
  }
  await router!.navigate({
    href: {
      team: '/teams/team-8/items/item-42?view=summary',
      sibling: '/teams/team-7/archive/item-42?view=summary',
      loaderDeps: '/teams/team-7/items/item-42?view=details',
    }[change],
  })
}

export function ready() {
  if (!diagnostics.mounted) {
    return false
  }
  // Matching hash Links only become active in the follow-up hydration commit.
  // Ending at the first mount effect would miss the work this scenario targets.
  for (let index = 0; index < hashLinkCount; index += 2) {
    if (
      document.getElementById(`hash-${index}`)?.getAttribute('data-status') !==
      'active'
    ) {
      return false
    }
  }
  return true
}

export function snapshot() {
  const matches: Array<AnyRouteMatch> | undefined = router?.state.matches
  return {
    diagnostics: { ...diagnostics },
    errors: [...errors],
    location: router?.state.location.href,
    matches: matches?.map((match) => ({
      status: match.status,
      context: match.context,
      loaderData: match.loaderData,
    })),
  }
}

export function dispose() {
  root?.unmount()
  router?.history.destroy()
}
