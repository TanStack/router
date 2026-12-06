import * as Vue from 'vue'
import { RouterProvider } from '@tanstack/vue-router'
import { hydrationTsr } from './hydrateStart'
import type { AnyRouter } from '@tanstack/router-core'

export const StartClient = Vue.defineComponent({
  name: 'StartClient',
  props: {
    router: {
      type: Object as () => AnyRouter,
      required: true,
    },
  },
  setup(props) {
    let tsr = hydrationTsr.get(props.router) ?? window.$_TSR
    hydrationTsr.delete(props.router)
    // After Vue hydration is complete, signal that router hydration is complete so cleanup can happen if stream has ended
    // Use nextTick to ensure all child component onMounted hooks have completed
    // This prevents the cleanup to happen before components have finished transitioning
    Vue.onMounted(() => {
      Vue.nextTick(() => {
        tsr?.h()
        tsr = undefined
      })
    })

    return () => <RouterProvider router={props.router} />
  },
})
