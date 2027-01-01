import { defineComponent, ref } from 'vue'
import { ClientOnly, createFileRoute } from '@tanstack/vue-router'

const Tab = defineComponent({
  setup() {
    const params = Route.useParams()
    const clicks = ref(0)

    return () => (
      <section data-testid={`${params.value.tab}-tab`}>
        <ClientOnly>
          <span data-testid="hydrated" />
        </ClientOnly>
        <button onClick={() => clicks.value++}>
          {`The ${params.value.tab} tab was clicked ${clicks.value} times`}
        </button>
      </section>
    )
  },
})

export const Route = createFileRoute('/tabs/$tab')({
  component: Tab,
})
