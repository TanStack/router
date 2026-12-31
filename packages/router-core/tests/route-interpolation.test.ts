import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, getRouteSegments } from '../src'
import {
  compileDecodeCharMap,
  hasMissingPathParams,
  interpolatePath,
} from '../src/path'
import * as routeTreeUtils from '../src/new-process-route-tree'
import { createTestRouter } from './routerTestUtils'
import type { RouteInterpolation } from '../src/path'

afterEach(() => vi.restoreAllMocks())

test.each([
  { path: '/static', params: {}, missing: false },
  { path: '/$id', params: {}, missing: true },
  { path: '/$id', params: { id: undefined }, missing: false },
  { path: '/$id', params: { id: '' }, missing: false },
  { path: '/{-$id}', params: {}, missing: false },
  { path: '/pre{-$id}suffix', params: { id: null }, missing: false },
  { path: '/files/$', params: {}, missing: true },
  { path: '/files/$', params: { _splat: null }, missing: true },
  { path: '/files/$', params: { _splat: '' }, missing: true },
  { path: '/files/{$}.txt', params: { _splat: 0 }, missing: false },
  { path: '/files/{$}.txt', params: { _splat: false }, missing: false },
  { path: '/files/$/ignored', params: { _splat: 'a/b' }, missing: false },
])(
  'preserves navigation availability for $path: $params',
  ({ path, params, missing }) => {
    const segments = routeTreeUtils.parseSegments(path)
    expect(hasMissingPathParams(segments, params)).toBe(missing)
  },
)

test('encodes splats equivalently without interpreting literal encoded separators', () => {
  const segments = routeTreeUtils.parseSegments('/files/$')
  for (const allowed of [[], ['@', '+'], ['%'], ['/']]) {
    const decoder = compileDecodeCharMap(allowed)
    for (const value of [
      '/a//b/',
      'docs/a b/c+d?x#y',
      'literal%2F/100%/caf\u00e9',
      'folder/\u6f22\u5b57/file',
    ]) {
      const expected = value
        .split('/')
        .map((part) => decoder(encodeURIComponent(part)))
        .join('/')
      expect(
        interpolatePath('/files/$', segments, { _splat: value }, decoder),
      ).toBe(`/files/${expected}`)
    }
  }
})

describe.each([false, true])(
  'prepared route interpolation (server: %s)',
  (server) => {
    test.each<[string, Record<string, unknown>, string, boolean?]>([
      ['/static/path/', {}, '/static/path/'],
      ['/items/$id', { id: 'one /@+?' }, '/items/one%20%2F@+%3F'],
      ['/items/$id', { id: 0 }, '/items/0'],
      ['/items/$id', { id: '' }, '/items/'],
      ['/items/$id', {}, '/items/undefined', true],
      ['/$id/$id/', { id: 'a' }, '/a/a/'],
      [
        '/items/Pre{$id}Suffix/{-$lang}',
        { id: 'a', lang: 'en' },
        '/items/PreaSuffix/en',
      ],
      ['/items/Pre{$id}Suffix/{-$lang}', { id: 'a' }, '/items/PreaSuffix'],
      [
        '/items/Pre{-$id}Suffix/$lang',
        { id: 'a', lang: false },
        '/items/PreaSuffix/false',
      ],
      ['/items/Pre{-$id}Suffix/$lang', { lang: 'en' }, '/items/en'],
      ['/files/$', { _splat: 'docs/a b/100%' }, '/files/docs/a%20b/100%25'],
      ['/files/$', { _splat: '' }, '/files', true],
      ['/files/Pre{$}Suffix/', { _splat: 'a/b' }, '/files/Prea/bSuffix/'],
      ['/files/$/child', { _splat: 'a/b' }, '/files/a/b'],
      [
        '/{-$lang}/files/{$}.txt',
        { lang: 'en', _splat: 'a/b' },
        '/en/files/a/b.txt',
      ],
      ['/{-$lang}/files/{$}.txt', { _splat: 0 }, '/files/0.txt'],
      ['//items//$id//', { id: 'a' }, '/items/a/'],
      ['/literal$dollar/{$id}/', { id: 'a' }, '/literal$dollar/a/'],
    ])('fills %s with %j', (path, params, expected, missing = false) => {
      const root = new BaseRootRoute({})
      const route = new BaseRoute({ getParentRoute: () => root, path })
      const history = createMemoryHistory({ initialEntries: ['/'] })
      createTestRouter({
        routeTree: root.addChildren([route]),
        history,
        isServer: server,
        scrollRestoration: false,
      })
      history.destroy()
      const decoder = compileDecodeCharMap(['@', '+'])
      // A template keeps nothing of the values that have been filled in.
      for (const values of [
        params,
        { id: 'x', lang: 'y', _splat: 'z' },
        params,
      ]) {
        const segments = getRouteSegments(route)
        const used = Object.create(null)
        const result = segments
          ? interpolatePath(route.fullPath, segments, values, decoder, used)
          : route.fullPath
        if (values === params) {
          expect(result).toBe(expected)
          expect(used).toEqual(
            '_splat' in params ? { ...params, '*': params._splat } : params,
          )
          expect(segments && hasMissingPathParams(segments, params)).toBe(
            missing,
          )
        }
      }
    })

    test('does not change prepared segments when an encoder throws', () => {
      const root = new BaseRootRoute({})
      const route = new BaseRoute({
        getParentRoute: () => root,
        path: '/$first/{-$second}',
      })
      const history = createMemoryHistory({ initialEntries: ['/'] })
      createTestRouter({
        routeTree: root.addChildren([route]),
        history,
        isServer: server,
        scrollRestoration: false,
      })
      history.destroy()
      const segments = getRouteSegments(route) as RouteInterpolation
      expect(() =>
        interpolatePath(route.fullPath, segments, {
          first: '\uD800',
          second: 'two',
        }),
      ).toThrow(URIError)
      expect(getRouteSegments(route)).toBe(segments)
      expect(
        interpolatePath(route.fullPath, segments, {
          first: 'one',
          second: 'two',
        }),
      ).toBe('/one/two')
    })
  },
)

test('compiles the template of a route once for locations and matches', () => {
  const root = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => root,
    path: '/items/Pre{$id}Suffix/{-$lang}',
  })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createTestRouter({
    routeTree: root.addChildren([route]),
    history,
    pathParamsAllowedCharacters: ['@'],
    scrollRestoration: false,
  })
  history.destroy()
  const parse = vi.spyOn(routeTreeUtils, 'parseSegments')
  router.buildLocation({
    to: '/items/Pre{$id}Suffix/{-$lang}',
    params: { id: 'first' },
  })
  for (let id = 0; id < 256; id++) {
    expect(
      router.buildLocation({
        to: '/items/Pre{$id}Suffix/{-$lang}',
        params: { id: String(id), lang: 'en' },
      }).href,
    ).toBe(`/items/Pre${id}Suffix/en`)
    expect(
      router.matchRoutes(`/items/Pre${id}Suffix/en`, {}).at(-1)?._strictParams,
    ).toEqual({ id: String(id), lang: 'en' })
  }
  expect(
    router.buildLocation({
      to: '/items/Pre{$id}Suffix/{-$lang}',
      params: { id: '@last' },
    }).href,
  ).toBe('/items/Pre@lastSuffix')
  expect(parse.mock.calls).toEqual([[route.fullPath]])
})

test.each([false, true])(
  'uses prepared segments for either trailing slash variant (server: %s)',
  (server) => {
    const root = new BaseRootRoute({})
    const route = new BaseRoute({
      getParentRoute: () => root,
      path: '/files/pre{$}.txt/',
    })
    const history = createMemoryHistory({ initialEntries: ['/'] })
    createTestRouter({
      routeTree: root.addChildren([route]),
      history,
      isServer: server,
      scrollRestoration: false,
    })
    history.destroy()
    const segments = getRouteSegments(route) as RouteInterpolation
    for (const path of [
      '/files/pre{$}.txt',
      '/files/pre{$}.txt/',
      '/files/pre{$}.txt',
    ]) {
      expect(interpolatePath(path, segments, { _splat: 'a/b' })).toBe(
        path.endsWith('/') ? '/files/prea/b.txt/' : '/files/prea/b.txt',
      )
    }
  },
)

test.each([
  ['/files/{$}.json', 'a/b', '/files/a/b.json/'],
  ['/docs/{$}', 'intro', '/docs/intro/'],
  ['/docs/{$}', '', '/docs/'],
  ['/docs/$', 'intro', '/docs/intro/'],
])('a splat ends with one slash: %s with "%s"', (path, _splat, pathname) => {
  const root = new BaseRootRoute({})
  const route = new BaseRoute({ getParentRoute: () => root, path })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createTestRouter({
    routeTree: root.addChildren([route]),
    history,
    trailingSlash: 'always',
  })
  expect(
    router.buildLocation({ to: path, params: { _splat } } as any).pathname,
  ).toBe(pathname)
  history.destroy()
})

test.each([false, true])(
  'preserves inherited wildcard tails (server: %s)',
  (server) => {
    for (const [path, expected] of [
      ['/files/{$}.txt', '/files/a/b.txt/child'],
      ['/{-$lang}/files/$', '/en/files/a/b'],
      ['/files/$', '/files/a/b'],
    ] as const) {
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({ getParentRoute: () => root, path })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: '/child',
      })
      const history = createMemoryHistory({ initialEntries: ['/'] })
      createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        history,
        isServer: server,
        scrollRestoration: false,
      })
      history.destroy()
      const params = { _splat: 'a/b', lang: 'en' }
      const segments = getRouteSegments(child) as RouteInterpolation
      expect(segments.at(-1)).not.toBe(
        (getRouteSegments(parent) as RouteInterpolation).at(-1),
      )
      expect(interpolatePath(child.fullPath, segments, params)).toBe(expected)
    }
  },
)
