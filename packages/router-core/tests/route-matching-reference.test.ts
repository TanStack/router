import { isDeepStrictEqual } from 'node:util'
import { expect, test } from 'vitest'
import { findRouteMatch } from '../src/new-process-route-tree'
import { processTestRouteTree } from './routerTestUtils'

/**
 * Compares the matcher with a slow and simple reference on random route trees:
 * try every route with every way to lay its segments over the URL, and take
 * the best result.
 */

type Params = Record<string, string>
type Parse = (params: Params) => unknown
type TestRoute = {
  id: string
  fullPath: string
  path?: string
  isRoot?: boolean
  children?: Array<TestRoute>
  options: { caseSensitive?: boolean; params?: { parse: Parse } }
}

/** Returns numbers from 0 to `limit - 1`, the same ones for the same seed. */
function createRandom(seed: number) {
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * limit)
  }
  // The first numbers of small seeds are close together.
  random(1)
  return random
}

function createTree(random: (limit: number) => number) {
  let count = 0
  const indexes = new Set<string>()
  function add(parent: TestRoute, depth: number) {
    const name = `p${++count}`
    let path = [
      ...['x', 'Y', 'xy', '/', undefined, `x/$${name}`, `{-$${name}}/x`],
      ...[`$${name}`, `$${name}`, `x{$${name}}`, `{$${name}}y`],
      ...[`{-$${name}}`, `{-$${name}}`, `x{-$${name}}`, `{-$${name}}y`],
      ...['$', '$', 'x{$}', '{$}y'],
    ][random(19)]
    const base = parent.fullPath === '/' ? '' : parent.fullPath
    // Only the last one of two index routes for one URL can be reached.
    const url = base.replace(/\$p\d+/g, '$').toLowerCase()
    if (path === '/' && (depth === 3 || indexes.has(url))) {
      path = 'x'
    }
    if (path === '/') {
      indexes.add(url)
    }
    const route: TestRoute = {
      id: `${parent.id}/${count}`,
      path,
      fullPath:
        path === undefined
          ? parent.fullPath
          : path === '/'
            ? `${base}/`
            : `${base}/${path}`,
      options: { caseSensitive: !random(4) },
    }
    if (path !== '/' && !random(4)) {
      route.options.params = {
        parse: (params) => Object.values(params).join('').length % 2 > 0,
      }
    }
    if (path === undefined || (path !== '/' && depth > 1 && random(2))) {
      const length = depth > 1 ? 1 + random(3) : 0
      route.children = Array.from({ length }, () => add(route, depth - 1))
    }
    return route
  }
  const root: TestRoute = {
    id: '',
    path: '/',
    fullPath: '/',
    isRoot: true,
    options: {},
  }
  root.children = Array.from({ length: 1 + random(5) }, () => add(root, 3))
  return root
}

type Segment = {
  /** What the segment accepts. A dynamic one captures its param. */
  text: RegExp
  /** Undefined for a static segment, and empty for a splat. */
  name?: string
  optional: boolean
}

function toSegment(segment: string, caseSensitive?: boolean): Segment {
  const [, prefix, optional, name, suffix] =
    /^(\w*)\{?(-?)\$(\w*)\}?(\w*)$/.exec(segment) ?? []
  return {
    name,
    optional: !!optional,
    text: new RegExp(
      name === undefined ? `^${segment}$` : `^${prefix}(.*)${suffix}$`,
      caseSensitive ? '' : 'i',
    ),
  }
}

type Match = { id: string; params: Params }

function findBest(root: TestRoute, url: string, fuzzy: boolean) {
  const parts = url.slice(1).split('/')
  const trailing = url !== '/' && !parts.at(-1)
  const end = parts.length - Number(!parts.at(-1))
  let best = ''
  let matches: Array<Match> = []

  /** Lays the remaining segments and parsers of a route over the URL. */
  function lay(
    route: TestRoute,
    [item, ...rest]: Array<Segment | Parse>,
    index: number,
    params: Params,
    statics: string,
    dynamics: string,
  ) {
    if (typeof item === 'function') {
      if (item(params)) {
        lay(route, rest, index, params, statics, dynamics)
      }
    } else if (!item) {
      const isIndex = route.fullPath.endsWith('/')
      const full =
        index === end && (!trailing || isIndex || params['*'] !== undefined)
      if (full || (fuzzy && !isIndex)) {
        // A static segment beats a param, a param an optional param, and the
        // first difference decides. Nothing beats an index of static segments.
        const score = [
          Number(full),
          Number(isIndex && !route.fullPath.includes('$')),
          statics.padEnd(9, '0'),
          dynamics.padEnd(9, '0'),
        ].join('')
        if (score > best) {
          best = score
          matches = []
        }
        if (score === best) {
          matches.push({
            id: route.id,
            params: full
              ? params
              : { ...params, '**': parts.slice(index).join('/') || '/' },
          })
        }
      }
    } else if (item.name === '') {
      const splat = item.text.exec(parts.slice(index).join('/'))?.[1]
      if (splat !== undefined) {
        const next = { ...params, '*': splat, _splat: splat }
        lay(route, rest, end, next, statics, dynamics)
      }
    } else {
      const { name, optional } = item
      const part = index < end ? parts[index]! : ''
      const found = part && item.text.exec(part)
      if (found) {
        const value = found[1]
        lay(
          route,
          rest,
          index + 1,
          // An optional param without a text is left out.
          name && (value || !optional) ? { ...params, [name]: value! } : params,
          statics + (name ? '0' : '1'),
          dynamics + (name ? (optional ? '1' : '2') : '0'),
        )
      }
      if (optional) {
        lay(route, rest, index, params, statics, dynamics)
      }
    }
  }

  function visit(route: TestRoute, items: Array<Segment | Parse>) {
    const { caseSensitive, params } = route.options
    for (const segment of route.path?.split('/') ?? []) {
      // What follows a splat is part of it.
      if (
        segment &&
        items.every((item) => item.name !== '' || !('text' in item))
      ) {
        items = items.concat(toSegment(segment, caseSensitive))
      }
    }
    items = items.concat(params?.parse ?? [])
    if ((route.path || !route.children) && !route.isRoot) {
      lay(route, items, 0, {}, '', '')
    }
    route.children?.forEach((child) => visit(child, items))
  }
  visit(root, [])
  return matches
}

test('finds the best route of random trees', () => {
  const differences = []
  let hits = 0
  for (let seed = 1; seed <= 300; seed++) {
    const random = createRandom(seed)
    const root = createTree(random)
    const { processedTree } = processTestRouteTree(root)
    for (let i = 0; i < 12; i++) {
      const parts = ['x', 'y', 'xy', 'x1y', '1', 'X', 'Xy']
      const url =
        '/' +
        Array.from({ length: random(5) }, () => parts[random(7)]).join('/') +
        (random(8) ? '' : '/')
      for (const fuzzy of [false, true]) {
        const expected = findBest(root, url.replace('//', '/'), fuzzy)
        const match = findRouteMatch(
          url.replace('//', '/'),
          processedTree,
          fuzzy,
        )
        const actual = match && {
          id: match.route.id,
          params: { ...match.rawParams },
        }
        if (actual) {
          hits++
        }
        if (
          actual
            ? !expected.some((item) => isDeepStrictEqual(item, actual))
            : expected.length
        ) {
          differences.push({ seed, url, fuzzy, actual, expected })
        }
      }
    }
  }

  expect(differences.slice(0, 3)).toEqual([])
  // The random URLs reach a route often enough.
  expect(hits).toBeGreaterThan(3_000)
})
