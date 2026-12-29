import {
  createBenchContainer,
  drainMicrotasks,
  noop,
  removeBenchContainer,
  warnClientMemoryDevMode,
} from '#memory-client/lifecycle'
import type { Framework, MountTestApp } from '#memory-client/lifecycle'

type RenderRouter = {
  load: () => Promise<void>
  subscribe: (event: 'onRendered', listener: () => void) => () => void
}

const mountUnmountIterations = 100

function assertEmptyBody() {
  if (document.body.childNodes.length !== 0) {
    throw new Error(
      `Expected document.body to be empty, found ${document.body.childNodes.length} child node(s)`,
    )
  }
}

export function createWorkload(
  framework: Framework,
  mountTestApp: MountTestApp,
) {
  warnClientMemoryDevMode(framework)

  let container: HTMLDivElement | undefined = undefined
  let unmount = noop

  async function open() {
    container = createBenchContainer()

    const mounted = mountTestApp(container)
    const router = mounted.router as RenderRouter
    unmount = mounted.unmount

    let unsubscribe = noop
    const rendered = new Promise<void>((resolve) => {
      unsubscribe = router.subscribe('onRendered', () => {
        resolve()
      })
    })

    await router.load()
    await rendered
    unsubscribe()
  }

  async function after() {
    unmount()
    removeBenchContainer(container)

    container = undefined
    unmount = noop
    await drainMicrotasks()
  }

  return {
    name: `retained client mount-unmount (${framework})`,
    // The last app stays open.
    async run() {
      for (let index = 0; index < mountUnmountIterations; index++) {
        await after()
        await open()
      }
    },
    async sanity() {
      assertEmptyBody()
      await open()
      await after()
      assertEmptyBody()
    },
    after,
  }
}
