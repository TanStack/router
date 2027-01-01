import * as Vue from 'vue'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { RouterProvider } from '../RouterProvider'
import type { AnyRouter } from '@tanstack/router-core'

let hydrationPromise: Promise<void> | undefined

/** The app for the browser. Mount it in `#__app`, which `<Body>` renders. */
export const RouterClient = Vue.defineComponent({
  name: 'RouterClient',
  props: {
    router: {
      type: Object as () => AnyRouter,
      required: true,
    },
  },
  setup(props) {
    // Vue leaves the page of the server as it is until this has loaded.
    const App = Vue.defineAsyncComponent(() => {
      hydrationPromise ??= hydrate(props.router).finally(() =>
        window.$_TSR!.h(),
      )
      return hydrationPromise.then(() => RouterProvider)
    })
    return () => <App router={props.router} />
  },
})
