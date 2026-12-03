// An RSC build of an app whose React is 18 fails at the config, saying RSC
// needs React 19 (the packages' peer ranges admit React 18 without RSC).
import { expect, test } from 'vitest'
import { rejection } from '../importProtection/start-apps'
import { buildStart } from '../build-start'
import { startBundlers } from '../build-harness'

test.for(startBundlers)(
  '%s build with RSC on and React 18: fails naming the React version',
  async (bundler) => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'node_modules/react/package.json': JSON.stringify({
            name: 'react',
            version: '18.3.1',
          }),
          'src/entry.ts': `export {}\n`,
        },
        entry: 'src/entry.ts',
        start: { rsc: { enabled: true } } as never,
      }),
    )
    expect(String(error)).toContain(
      'React Server Components (`rsc.enabled`) need React 19 or later, and this app has react@18.3.1',
    )
  },
)
