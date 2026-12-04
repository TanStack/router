// A denied import the client keeps only part of is judged like one kept whole, in builds (SPEC J6.4).
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import { rejection } from '../../importProtection/start-apps'
import {
  clientMark,
  expectedImporters,
  expectedServerImporters,
  mockedLeaks,
  partialPruneApp,
  partialPruneProtection,
  readLeaks,
  realMark,
  serverCaseApp,
} from './partial-prune-cases'
import { importersIn } from './hosts'

describe.each(startBundlers)('%s build', (bundler) => {
  test('mock mode: each partly kept import gets the mock, and its importer is reported', async () => {
    const built = await buildStart({
      bundler,
      files: partialPruneApp,
      entry: 'src/entry.ts',
      start: {
        importProtection: { ...partialPruneProtection, behavior: 'mock' },
      },
    })
    const { result } = await built.client.run(
      `${describeValuePrelude}${readLeaks}`,
    )
    expect({
      ...(result as object),
      realCode: built.client.where(realMark),
      reported: importersIn(built, 'client'),
      serverRealCode: built.ssr.where(clientMark),
      serverReported: importersIn(built, 'server'),
    }).toEqual({
      ...mockedLeaks,
      realCode: 'nowhere',
      reported: expectedImporters,
      serverRealCode: 'nowhere',
      serverReported: expectedServerImporters,
    })
  })

  test('error mode: the build fails, naming the importer of each partly kept import', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: partialPruneApp,
        entry: 'src/entry.ts',
        start: {
          importProtection: { ...partialPruneProtection, behavior: 'error' },
        },
      }),
    )
    expect(importersIn(error, 'client')).toEqual(expectedImporters)
  })

  test('error mode: the build fails, naming the importer of a partly kept import on the server', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: serverCaseApp,
        entry: 'src/entry.ts',
        start: {
          importProtection: { ...partialPruneProtection, behavior: 'error' },
        },
      }),
    )
    expect({
      client: importersIn(error, 'client'),
      server: importersIn(error, 'server'),
    }).toEqual({ client: [], server: expectedServerImporters })
  })
})
