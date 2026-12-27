import assert from 'node:assert/strict'
import { promiseHooks } from 'node:v8'
import type { AnyRoute, GetStoreConfig } from '@tanstack/router-core'

const requests = 100

export async function countPromises(load: () => Promise<void>) {
  // Let our caller attach its continuation before installing isolate-wide hooks.
  await Promise.resolve()
  const counts = { init: 0, before: 0 }
  const stop = promiseHooks.createHook({
    init() {
      counts.init++
    },
    before() {
      counts.before++
    },
  })
  try {
    await load()
  } finally {
    stop()
  }
  return counts
}

async function createWorkloads() {
  const { createMemoryHistory } = await import('@tanstack/history')
  const {
    BaseRootRoute,
    BaseRoute,
    RouterCore,
    createNonReactiveMutableStore,
    createNonReactiveReadonlyStore,
  } = await import('@tanstack/router-core')
  const getStoreConfig: GetStoreConfig = () => ({
    createMutableStore: createNonReactiveMutableStore,
    createReadonlyStore: createNonReactiveReadonlyStore,
    batch: (fn) => fn(),
  })
  const root = new BaseRootRoute({})
  const branches: Array<AnyRoute> = []

  function branch(name: 'none' | 'leaf' | 'mixed', depth: number) {
    const data: Array<number | undefined> = [undefined]
    let path = ''
    let route: AnyRoute = root
    for (let level = 1; level <= depth; level++) {
      const parent: AnyRoute = route
      const segment = level === 1 ? `/${name}-${depth}` : `/p${level}`
      path += segment
      let loader
      if (name === 'mixed') {
        loader = level % 2 ? () => level : async () => level
      } else if (name === 'leaf' && level === depth) {
        loader = () => level
      }
      data.push(loader ? level : undefined)
      route = new BaseRoute({
        getParentRoute: () => parent,
        path: segment,
        loader,
      })
      if (parent === root) {
        branches.push(route)
      } else {
        parent.addChildren([route])
      }
    }
    return { name, depth, path, data }
  }

  const scenarios = [2, 6].flatMap((depth) => [
    branch('none', depth),
    branch('leaf', depth),
    branch('mixed', depth),
  ])
  const routeTree = root.addChildren(branches)
  function createRouter(path: string) {
    const history = createMemoryHistory({ initialEntries: [path] })
    return new RouterCore({ routeTree, history }, getStoreConfig)
  }
  return { createRouter, scenarios }
}

async function run() {
  assert.equal(process.env.NODE_ENV, 'production', 'Use NODE_ENV=production')
  const { isServer } = await import('@tanstack/router-core/isServer')
  assert.equal(isServer, true, 'Expected the Node server export')
  const { createRouter, scenarios } = await createWorkloads()
  const resolved = Promise.resolve()

  async function measure(scenario?: (typeof scenarios)[number]) {
    let counts
    for (let i = 0; i <= requests; i++) {
      const router = scenario && createRouter(scenario.path)
      try {
        const load = router ? () => router.load() : () => resolved
        if (i === 0) {
          // Warm lazy Node builtins and the route tree without a hook.
          await load()
        } else {
          const sample = await countPromises(load)
          counts ??= sample
          assert.deepEqual(
            sample,
            counts,
            `Unstable counts: ${scenario?.path ?? 'control'}`,
          )
        }
        if (router && scenario) {
          const { matches } = router.state
          assert.equal(matches.at(-1)?.routeId, scenario.path)
          assert.equal(matches.length, scenario.data.length)
          for (const [index, match] of matches.entries()) {
            assert.equal(match.status, 'success')
            assert.equal(match.loaderData, scenario.data[index])
          }
        }
      } finally {
        router?.history.destroy()
      }
    }
    assert.ok(counts)
    return counts
  }

  const externalAwait = await measure()
  const loads = []
  for (const scenario of scenarios) {
    const counts = await measure(scenario)
    loads.push({
      scenario: scenario.name,
      depth: scenario.depth,
      init: counts.init - externalAwait.init,
      before: counts.before - externalAwait.before,
    })
  }
  const report = { node: process.version, requests, externalAwait, loads }
  console.log(JSON.stringify(report, null, 2))
}

if (import.meta.main) {
  await run()
}
