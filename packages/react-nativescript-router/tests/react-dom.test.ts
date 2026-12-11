import * as React from 'react'
import { describe, expect, test, vi } from 'vitest'
import { reconciler } from '@nativescript-community/react'
import { flushSync } from '../src/react-dom'

// The renderer's host config leaves timer updates on the default event
// priority, which this host config reproduces with the same reconciler.
vi.mock('@nativescript-community/react', async () => {
  const { createRequire } = await import('node:module')
  const { createContext } = await import('react')
  const require = createRequire(import.meta.url)
  const rendererRequire = createRequire(
    require.resolve('@nativescript-community/react/package.json'),
  )
  const createReconciler = rendererRequire('react-reconciler')
  const noEventPriority = 0
  const defaultEventPriority = 32
  let currentUpdatePriority = noEventPriority
  const notPendingTransition = {
    pending: false,
    data: null,
    method: null,
    action: null,
  }

  return {
    reconciler: createReconciler({
      supportsMutation: true,
      supportsPersistence: false,
      supportsHydration: false,
      isPrimaryRenderer: true,
      noTimeout: -1,
      scheduleTimeout: setTimeout,
      cancelTimeout: clearTimeout,
      supportsMicrotasks: true,
      scheduleMicrotask: queueMicrotask,
      getCurrentUpdatePriority: () => currentUpdatePriority,
      setCurrentUpdatePriority: (priority: number) => {
        currentUpdatePriority = priority
      },
      resolveUpdatePriority: () =>
        currentUpdatePriority !== noEventPriority
          ? currentUpdatePriority
          : defaultEventPriority,
      NotPendingTransition: notPendingTransition,
      HostTransitionContext: createContext(notPendingTransition),
      getRootHostContext: () => ({}),
      getChildHostContext: (context: object) => context,
      getPublicInstance: (instance: unknown) => instance,
      prepareForCommit: () => null,
      resetAfterCommit: () => undefined,
      clearContainer: () => undefined,
      shouldSetTextContent: () => false,
      detachDeletedInstance: () => undefined,
      maySuspendCommit: () => false,
      trackSchedulerEvent: () => undefined,
      resolveEventType: () => null,
      resolveEventTimeStamp: () => -1.1,
      requestPostPaintCallback: () => undefined,
      shouldAttemptEagerTransition: () => false,
      resetFormInstance: () => undefined,
      getInstanceFromNode: () => null,
      beforeActiveInstanceBlur: () => undefined,
      afterActiveInstanceBlur: () => undefined,
      prepareScopeUpdate: () => undefined,
      getInstanceFromScope: () => null,
    }),
  }
})

describe('flushSync', () => {
  test('commits updates queued outside React events before returning', async () => {
    let setValue: (value: number) => void = () => undefined
    let committed = 0
    function Counter() {
      const [value, setState] = React.useState(0)
      setValue = setState
      React.useLayoutEffect(() => {
        committed = value
      }, [value])
      return null
    }

    const root = reconciler.createContainer(
      {},
      1,
      null,
      false,
      null,
      '',
      () => undefined,
      () => undefined,
      () => undefined,
      null,
    )
    reconciler.updateContainerSync(React.createElement(Counter), root)
    reconciler.flushSyncWork()

    const result = await new Promise((resolve) => {
      setTimeout(() => {
        const returned = flushSync(() => {
          setValue(1)
          return 'done'
        })
        resolve([returned, committed])
      })
    })

    expect(result).toEqual(['done', 1])
  })
})
