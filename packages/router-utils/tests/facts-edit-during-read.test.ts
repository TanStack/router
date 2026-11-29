/**
 * A module edited while `marker`'s read of it is in flight: once the edit's
 * event lands, the cache answers the edited text. Sole coverage: no dev
 * server can hold a filesystem read open.
 */
import { describe, expect, it } from 'vitest'
import { RawFactsCache } from '../src/compiler'

const spec = '@tanstack/react-start/server-only'
const before = `import '${spec}'\nexport const before = 1\n`
const edited = `export const after = 2\n`

type Event = 'event with its text' | 'plain event' | 'expireVirtual'

/** The first read returns the text it found when it started, once released. */
function heldFirstRead() {
  let text = before
  let reads = 0
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const read = async () => {
    reads++
    const found = text
    if (reads === 1) {
      await held
    }
    return found
  }
  const cache = new RawFactsCache({
    readFile: read,
    loadVirtual: read,
    markerSpecifiers: { [spec]: 'server-only' },
  })
  return {
    cache,
    release,
    edit: () => (text = edited),
  }
}

describe('a module edited while marker reads it', () => {
  it.each<[Event, string]>([
    ['event with its text', '/app/src/mod.ts'],
    ['plain event', '/app/src/mod.ts'],
    ['expireVirtual', '\0virtual:mod'],
  ])('%s: the cache answers the edited text', async (event, id) => {
    const { cache, release, edit } = heldFirstRead()
    const first = cache.marker(id, 'client')
    await Promise.resolve()
    edit()
    if (event === 'expireVirtual') {
      cache.expireVirtual('client')
    } else if (event === 'event with its text') {
      cache.markStale(id, { text: edited, revision: 'edited' })
    } else {
      cache.markStale(id)
    }
    release()
    await first
    expect(await cache.marker(id, 'client')).toBeNull()
    expect(
      Object.keys((await cache.get(id, 'client')).summary?.exports ?? {}),
    ).toEqual(['after'])
  })
})
