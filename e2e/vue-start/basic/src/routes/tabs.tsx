import { KeepAlive, defineComponent, h } from 'vue'
import { Link, createFileRoute, useOutlet } from '@tanstack/vue-router'

// Every tab that has been visited stays alive.
const Tabs = defineComponent({
  setup() {
    const outlet = useOutlet()

    return () => (
      <>
        <Link to="/tabs/$tab" params={{ tab: 'first' }}>
          First tab
        </Link>{' '}
        <Link to="/tabs/$tab" params={{ tab: 'second' }}>
          Second tab
        </Link>
        <KeepAlive>{outlet.value && h(outlet.value)}</KeepAlive>
      </>
    )
  },
})

export const Route = createFileRoute('/tabs')({
  component: Tabs,
})
