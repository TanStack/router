import * as Vue from 'vue'
import { RouterProvider } from '../RouterProvider'
import type { AnyRouter } from '@tanstack/router-core'

// As in `RouterClient`: it is a part of what `Vue.useId()` returns.
const App = Vue.defineAsyncComponent(() => Promise.resolve(RouterProvider))

/** The app for the server. Its root route renders the document with `<Html>`. */
export const RouterServer = Vue.defineComponent({
  name: 'RouterServer',
  props: {
    router: {
      type: Object as () => AnyRouter,
      required: true,
    },
  },
  setup: (props) => () => <App router={props.router} />,
})
