import { describe, expect, it } from 'vitest'
import {
  appendUniqueUserTags,
  encodeManifestRouteKey,
  getManifestRoute,
} from '../src/manifest'
import type { Manifest, RouterManagedTag } from '../src/manifest'

describe('getManifestRoute', () => {
  const route = { preloads: ['/assets/gallery.js'] }
  const manifest: Manifest = {
    routes: {
      '#-{-$locale}#-gallery': route,
      __root__: { preloads: ['/assets/root.js'] },
    },
  }

  it('resolves a raw route id to the dehydrated manifest key', () => {
    expect(getManifestRoute(manifest, '/{-$locale}/gallery')).toBe(route)
  })

  it('still resolves already-dehydrated and raw manifest keys', () => {
    expect(getManifestRoute(manifest, '#-{-$locale}#-gallery')).toBe(route)
    expect(getManifestRoute(manifest, '__root__')?.preloads).toEqual([
      '/assets/root.js',
    ])
    expect(getManifestRoute(manifest, '/missing')).toBeUndefined()
    expect(getManifestRoute(undefined, '/{-$locale}/gallery')).toBeUndefined()
  })
})

describe('encodeManifestRouteKey', () => {
  // Pin the wire format: '#' escapes to '##' first, then '/' becomes '#-'.
  // Unlike the match-id encoding ('/' -> '#'), this is a prefix code, so a
  // literal '#' in a custom route id can never collide with a '/' separator.
  const hashRoute = { preloads: ['/assets/hash.js'] }
  const slashRoute = { preloads: ['/assets/slash.js'] }
  const collisionManifest: Manifest = {
    routes: {
      '#-a##b': hashRoute,
      '#-a#-b': slashRoute,
      '#-a##b#-first': { preloads: ['/assets/first.js'] },
      '#-a#-b#-second': { preloads: ['/assets/second.js'] },
    },
  }

  it('keeps ids that differ only by # vs / distinct', () => {
    expect(encodeManifestRouteKey('/a#b')).toBe('#-a##b')
    expect(encodeManifestRouteKey('/a/b')).toBe('#-a#-b')
    expect(encodeManifestRouteKey('/a#b')).not.toBe(
      encodeManifestRouteKey('/a/b'),
    )

    expect(getManifestRoute(collisionManifest, '/a#b')).toBe(hashRoute)
    expect(getManifestRoute(collisionManifest, '/a/b')).toBe(slashRoute)
    expect(getManifestRoute(collisionManifest, '/a#b/first')?.preloads).toEqual(
      ['/assets/first.js'],
    )
    expect(
      getManifestRoute(collisionManifest, '/a/b/second')?.preloads,
    ).toEqual(['/assets/second.js'])
  })

  it('emits no slashes and leaves slash-free ids unchanged', () => {
    for (const id of ['/a#b', '/a/b', '/{-$locale}/gallery', '/']) {
      expect(encodeManifestRouteKey(id)).not.toContain('/')
    }
    expect(encodeManifestRouteKey('__root__')).toBe('__root__')
  })
})

describe('appendUniqueUserTags', () => {
  it('does not modify the target for an empty category', () => {
    const existing: RouterManagedTag = {
      tag: 'meta',
      attrs: {
        name: 'description',
        content: 'existing',
      },
    }
    const target = [existing]

    appendUniqueUserTags(target, [])

    expect(target).toEqual([existing])
  })

  it('appends a single tag unchanged', () => {
    const tag: RouterManagedTag = {
      tag: 'title',
      children: 'Home',
    }
    const target: Array<RouterManagedTag> = []

    appendUniqueUserTags(target, [tag])

    expect(target).toEqual([tag])
    expect(target[0]).toBe(tag)
  })

  it('dedupes equivalent tags within one appended category', () => {
    const firstTag: RouterManagedTag = {
      tag: 'link',
      attrs: {
        href: '/style.css',
        rel: 'stylesheet',
      },
    }
    const duplicateTag: RouterManagedTag = {
      tag: 'link',
      attrs: {
        href: '/style.css',
        rel: 'stylesheet',
      },
    }
    const nextTag: RouterManagedTag = {
      tag: 'link',
      attrs: {
        href: '/next.css',
        rel: 'stylesheet',
      },
    }
    const target: Array<RouterManagedTag> = []

    appendUniqueUserTags(target, [firstTag, duplicateTag, nextTag])

    expect(target).toEqual([firstTag, nextTag])
    expect(target[0]).toBe(firstTag)
  })

  it('keeps tags that differ by attributes within one category', () => {
    const target: Array<RouterManagedTag> = []

    appendUniqueUserTags(target, [
      {
        tag: 'meta',
        attrs: {
          name: 'description',
          content: 'first',
        },
      },
      {
        tag: 'meta',
        attrs: {
          name: 'description',
          content: 'second',
        },
      },
    ])

    expect(target).toEqual([
      {
        tag: 'meta',
        attrs: {
          name: 'description',
          content: 'first',
        },
      },
      {
        tag: 'meta',
        attrs: {
          name: 'description',
          content: 'second',
        },
      },
    ])
  })

  it('dedupes only within the appended tag category', () => {
    const tag: RouterManagedTag = {
      tag: 'link',
      attrs: {
        href: '/style.css',
        rel: 'stylesheet',
      },
    }
    const target: Array<RouterManagedTag> = []

    appendUniqueUserTags(target, [tag, tag])
    appendUniqueUserTags(target, [tag])

    expect(target).toEqual([tag, tag])
  })
})
