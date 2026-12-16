import { afterEach, expect, test, vi } from 'vitest'
import { benchLifecycle } from '../../cpu-simulation'
import { createScenarioSetup } from '../scenarios/harness'
import { LINK_COUNT, getSourceUrl } from './cases'
import { samplingOptions } from './scenario'
import type * as App from './src/client-preload'

const appModulePath = './dist/client-preload/app.js'
const app: typeof App = await import(/* @vite-ignore */ appModulePath)
if (app.serverEnvironment !== false) {
  throw new Error(
    'Link preload benchmarks must use the production client build',
  )
}

afterEach(() => vi.unstubAllGlobals())

const modes = ['disabled', 'hoisted', 'prepared', 'inline'] as const
for (const parentOnly of [false, true]) {
  for (const mode of parentOnly ? modes : ([...modes, 'changed'] as const)) {
    const label = parentOnly ? 'Link parent update' : 'Link reconciliation'
    test(`${label}: ${mode}`, async ({ bench }) => {
      let mounted: ReturnType<typeof app.mountPreloadLinks>
      let anchors: NodeListOf<HTMLAnchorElement>
      let requests = 0
      let renders = 0
      const pending = new Map<number, number | undefined>()
      // Record wakeups without ever delivering idle work.
      vi.stubGlobal(
        'requestIdleCallback',
        (_: IdleRequestCallback, options?: IdleRequestOptions) => {
          pending.set(++requests, options?.timeout)
          return requests
        },
      )
      vi.stubGlobal('cancelIdleCallback', (id: number) => pending.delete(id))

      function check(pass: number) {
        expect(anchors).toHaveLength(LINK_COUNT)
        if (parentOnly) {
          expect(mounted.getLinkRenders()).toBe(
            LINK_COUNT * (mode === 'inline' ? renders : 1),
          )
        }
        for (const [index, anchor] of anchors.entries()) {
          if (
            !anchor.isConnected ||
            anchor.dataset.pass !== (parentOnly ? undefined : String(pass)) ||
            anchor.getAttribute('href') !== `/items/item-${index % 40}`
          ) {
            throw new Error(`Link ${index} did not reconcile in place`)
          }
        }
        expect(requests).toBe(
          mode === 'disabled' ? 0 : mode === 'changed' ? renders : 1,
        )
        expect([...pending.values()]).toEqual(
          mode === 'disabled' ? [] : [mode === 'changed' && pass ? 2000 : 1000],
        )
      }

      const scenario = createScenarioSetup({
        frameworkLabel: 'React',
        initialUrl: getSourceUrl('shared-params', 0),
        mount(container, history) {
          requests = 0
          renders = 1
          mounted = app.mountPreloadLinks(container, history, mode, parentOnly)
          anchors = container.querySelectorAll('a')
          return mounted
        },
        steps: [1, 0].map((pass) => ({
          type: 'run' as const,
          run() {
            mounted.render(pass)
            renders++
          },
        })),
        assertAfterStep: (index) => check(1 - index),
      })
      function finish() {
        try {
          check(0)
        } finally {
          scenario.after()
        }
        expect(pending.size).toBe(0)
      }

      await bench(
        `client Links${parentOnly ? ' parent update' : ''}: preload=${mode}`,
        benchLifecycle({ before: scenario.before, after: finish }),
        async () => {
          await scenario.tick()
          await scenario.tick()
          await scenario.finishBatch()
        },
      ).run(samplingOptions)
    })
  }
}
