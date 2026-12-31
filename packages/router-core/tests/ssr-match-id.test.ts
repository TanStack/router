import { describe, expect, it } from 'vitest'
import { dehydrateSsrMatchId, hydrateSsrMatchId } from '../src/ssr/ssr-match-id'

describe('ssr match id codec', () => {
  it('removes forward slashes in dehydrated ids', () => {
    const dehydratedId = dehydrateSsrMatchId(
      '/$orgId/projects/$projectId//acme/projects/dashboard/{}',
    )

    expect(dehydratedId).not.toContain('/')
    expect(dehydratedId).not.toContain('\0')
  })

  it('leaves ids without slashes unchanged', () => {
    expect(dehydrateSsrMatchId('plain-id')).toBe('plain-id')
    expect(hydrateSsrMatchId('__root__')).toBe('__root__')
  })

  it('keeps distinct slash-delimited ids distinct', () => {
    expect(dehydrateSsrMatchId('/posts/1')).not.toBe(
      dehydrateSsrMatchId('/posts1'),
    )
  })

  it('round-trips route ids through dehydrate and hydrate', () => {
    for (const id of [
      '__root__',
      '/',
      '/{-$locale}',
      '/{-$locale}/gallery',
      '/(root)/markkort_/kort',
    ]) {
      const dehydrated = dehydrateSsrMatchId(id)
      expect(dehydrated).not.toContain('/')
      expect(hydrateSsrMatchId(dehydrated)).toBe(id)
    }
  })
})
