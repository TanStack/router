import { expect, test } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  composeRewrites,
  executeRewriteInput,
} from '@tanstack/router-core'
import {
  benchName,
  consumeBenchValue,
  coreBenchOptions,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'
import type { LocationRewrite } from '@tanstack/router-core'

const REWRITE_ROUNDS = 64
const PARSE_ROUNDS = 32

const localeRewrite: LocationRewrite = {
  input: ({ url }) => {
    if (url.pathname.startsWith('/en-US/')) {
      url.pathname = url.pathname.slice(6)
    } else if (url.pathname.startsWith('/de-DE/')) {
      url.pathname = url.pathname.slice(6)
    }
    return url
  },
  output: ({ url }) => {
    if (!url.pathname.startsWith('/en-US/')) {
      url.pathname = `/en-US${url.pathname}`
    }
    return url
  },
}

const legacyAliasRewrite: LocationRewrite = {
  input: ({ url }) => {
    if (url.pathname.startsWith('/legacy/')) {
      url.pathname = `/items/${url.pathname.slice(8)}`
    }
    return url
  },
  output: ({ url }) => url,
}

const composedRewrite = composeRewrites([localeRewrite, legacyAliasRewrite])

const sampleUrls = [
  'https://example.com/en-US/items/42?page=2&sort=asc#details',
  'https://example.com/de-DE/legacy/99?filter=active',
  'https://example.com/en-US/legacy/17?page=1',
  'https://example.com/items/100?tab=overview',
  'https://example.com/en-US/items/200?page=4&sort=desc',
  'https://example.com/de-DE/items/300?filter=all',
  'https://example.com/legacy/400?page=9',
  'https://example.com/en-US/items/500#top',
]

const samplePathnames = sampleUrls.map((raw) => new URL(raw).pathname)
const reusableUrl = new URL('https://example.com/')

const root = new BaseRootRoute({})
const itemRoute = new BaseRoute({
  getParentRoute: () => root,
  path: '/items/$itemId',
})

const history = createBenchHistory('/app/en-US/items/42?page=2')
const router = createCoreBenchRouter({
  routeTree: root.addChildren([itemRoute]),
  history,
  basepath: '/app',
  rewrite: composedRewrite,
})
history.destroy()

const rawLocations = sampleUrls.map((raw) => {
  const parsed = new URL(raw)
  const href = `/app${parsed.pathname}${parsed.search}${parsed.hash}`
  return {
    href,
    pathname: `/app${parsed.pathname}`,
    search: parsed.search,
    hash: parsed.hash,
    state: { __TSR_index: 0 },
  }
})

// Pre-bench sanity assertions.
{
  reusableUrl.pathname = samplePathnames[1]!
  const rewritten = executeRewriteInput(composedRewrite, reusableUrl)
  expect(rewritten.pathname).toBe('/items/99')

  const parsedLocation = router.parseLocation(rawLocations[1]!)
  expect(parsedLocation.pathname).toBe('/items/99')
  expect(parsedLocation.search).toEqual({ filter: 'active' })
}

test('rewrites: executeRewriteInput composed locale + alias (512 calls)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'rewrites: executeRewriteInput composed locale + alias (512 calls)',
    ),
    () => {
      let pathLength = 0
      for (let round = 0; round < REWRITE_ROUNDS; round++) {
        for (const pathname of samplePathnames) {
          reusableUrl.pathname = pathname
          const result = executeRewriteInput(composedRewrite, reusableUrl)
          pathLength += result.pathname.length
        }
      }
      consumeBenchValue(pathLength)
    },
  ).run(coreBenchOptions)
})

test('rewrites: router.parseLocation with basepath + rewrite (256 calls)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'rewrites: router.parseLocation with basepath + rewrite (256 calls)',
    ),
    () => {
      let pathLength = 0
      for (let round = 0; round < PARSE_ROUNDS; round++) {
        for (const rawLocation of rawLocations) {
          const parsed = router.parseLocation(rawLocation)
          pathLength += parsed.pathname.length
        }
      }
      consumeBenchValue(pathLength)
    },
  ).run(coreBenchOptions)
})
