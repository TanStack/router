import { describe, expect, test } from 'vitest'
import { _getAssetMatches } from '../src'
import type { AnyRouteMatch } from '../src'

describe('_getAssetMatches', () => {
  test('does not cross an ordinary data-only pending boundary', () => {
    const matches = [
      { index: 0, status: 'success' },
      { index: 1, status: 'pending', ssr: 'data-only' },
      { index: 2, status: 'success' },
    ] as Array<AnyRouteMatch>

    expect(_getAssetMatches(matches)).toEqual(matches.slice(0, 2))
  })

  test('limits a hydration handoff to its verified asset prefix', () => {
    const matches = [
      { index: 0, status: 'success' },
      {
        index: 1,
        status: 'pending',
        ssr: 'data-only',
        _assetEnd: 3,
      },
      { index: 2, status: 'success' },
      { index: 3, status: 'success' },
    ] as Array<AnyRouteMatch>

    expect(_getAssetMatches(matches)).toEqual(matches.slice(0, 3))
  })
})
