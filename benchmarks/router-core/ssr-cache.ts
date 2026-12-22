import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { endMemoryTurn } from '../memory/turn.ts'

async function measure(workload: string, paths: string) {
  assert.equal(process.env.NODE_ENV, 'production')
  assert.equal(isServer, true, 'Expected the Node server export')
  assert(workload === 'load' || workload === 'match')
  assert(paths === 'unique' || paths === 'repeated')
  const gc = global.gc
  assert(gc, 'Run the worker with --expose-gc')

  let parses = 0
  const root = new BaseRootRoute({})
  const item = new BaseRoute({
    getParentRoute: () => root,
    path: '/items/$id',
    params: {
      parse(params) {
        parses++
        return params
      },
    },
  })
  const routeTree = root.addChildren([item])
  function createRouter(href: string) {
    const history = createMemoryHistory({ initialEntries: [href] })
    return new RouterCore({ routeTree, history }, () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }))
  }

  const matcher = createRouter('/')
  const idAt = (n: number) => `item-${paths === 'unique' ? 10000 + n : 10001}`
  async function request(id: string, n: number) {
    const path = `/items/${id}`
    if (workload === 'match') {
      // Mirror load's destination, current location and final match lookups.
      for (let i = 0; i < 3; i++) {
        assert.equal(matcher.getMatchedRoutes(path)[1].id, id)
      }
      return
    }

    const router = createRouter(`${path}?q=q-${n}`)
    try {
      await router.load()
      const leaf = router.state.matches.at(-1)
      assert.equal(leaf?.status, 'success')
      assert.equal(leaf?.params.id, id)
      assert.equal(leaf?.search.q, `q-${n}`)
    } finally {
      router.history.destroy()
    }
  }

  // Warm both processes on the same small set without filling the cache.
  for (let i = 0; i < 5000; i++) {
    await request(`warm-${10000 + (i % 16)}`, i)
  }

  let completed = 0
  const heapAt = async (count: number) => {
    while (completed < count) {
      completed++
      await request(idAt(completed), completed)
    }
    for (let i = 0; i < 8; i++) {
      await endMemoryTurn()
      gc()
    }
    return process.memoryUsage().heapUsed
  }
  const fillStart = await heapAt(480)
  const fillEnd = await heapAt(800)
  const lateStart = await heapAt(3000)
  const lateEnd = await heapAt(8000)

  // Only probe after sampling: a hit sets SIEVE's visited bit. Unlike load,
  // getMatchedRoutes runs the candidate parser only on a cache miss.
  function probe(id: string) {
    const before = parses
    assert.equal(matcher.getMatchedRoutes(`/items/${id}`)[1].id, id)
    return parses === before ? 'hit' : 'miss'
  }
  const newest = probe(idAt(8000))
  const at3000 = probe(idAt(3000))
  const first = probe(idAt(1))
  assert.equal(newest, 'hit', 'Latest path was not cached across requests')
  assert.equal(probe('unseen'), 'miss', 'Could not observe a cold match')
  matcher.history.destroy()
  return {
    fill: fillEnd - fillStart,
    late: lateEnd - lateStart,
    first,
    at3000,
    newest,
  }
}

function run(
  workload: string,
  paths: string,
): Awaited<ReturnType<typeof measure>> {
  const output = execFileSync(
    process.execPath,
    ['--expose-gc', import.meta.filename, workload, paths],
    { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } },
  )
  return JSON.parse(output)
}

const [, , workload, paths] = process.argv
if (workload && paths) {
  console.log(JSON.stringify(await measure(workload, paths)))
} else {
  console.log(
    `${process.version} post-GC heapUsed change (bytes): fill 480-800, late 3000-8000`,
  )
  const rows = []
  for (const mode of ['load', 'match']) {
    const unique = run(mode, 'unique')
    const repeated = run(mode, 'repeated')
    rows.push(
      { mode, paths: 'unique', ...unique },
      { mode, paths: 'repeated', ...repeated },
      {
        mode,
        paths: 'difference',
        fill: unique.fill - repeated.fill,
        late: unique.late - repeated.late,
      },
    )
  }
  console.table(rows)
}
