import { runInNewContext } from 'node:vm'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { onTestFinished } from 'vitest'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import { RouterProvider } from '../src'
import type { AnyRouter } from '@tanstack/router-core'
import type { TsrSsrGlobal } from '@tanstack/router-core/ssr/client'

export async function dehydrateToBootstrap(
  router: AnyRouter,
): Promise<TsrSsrGlobal> {
  try {
    attachRouterServerSsrUtils({ router, manifest: { routes: {} } })
    await router.load()
    await router.serverSsr!.dehydrate()

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    if (!scripts?.before.length) {
      throw new Error(
        'Expected server dehydration to produce a bootstrap script',
      )
    }

    const context: {
      document: { currentScript: { remove: () => void } }
      self?: unknown
      $_TSR?: TsrSsrGlobal
    } = {
      document: {
        currentScript: {
          remove() {},
        },
      },
    }
    context.self = context
    for (const script of scripts.before) {
      runInNewContext(script.children!, context)
    }

    if (!context.$_TSR) {
      throw new Error('Expected bootstrap script to initialize $_TSR')
    }
    return context.$_TSR
  } catch (error) {
    router.serverSsr?.cleanup()
    throw error
  }
}

/** Mounts the app over the markup that a server has rendered. */
export async function hydrateApp(
  makeRouter: (url: string, isServer: boolean) => AnyRouter,
  serverUrl: string,
  url: string,
) {
  const makeApp = (router: AnyRouter) =>
    Vue.createSSRApp(() => Vue.h(RouterProvider, { router }))
  const serverRouter = makeRouter(serverUrl, true)
  const container = document.createElement('div')
  document.body.append(container)
  const bootstrap = await dehydrateToBootstrap(serverRouter)
  container.innerHTML = await renderToString(makeApp(serverRouter))
  serverRouter.serverSsr?.cleanup()

  const router = makeRouter(url, false)
  window.$_TSR = bootstrap
  await hydrate(router)
  const app = makeApp(router)
  onTestFinished(() => {
    app.unmount()
    container.remove()
  })
  return { container, router, mount: () => app.mount(container) }
}
