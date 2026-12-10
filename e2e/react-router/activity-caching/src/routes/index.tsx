import { createFileRoute } from '@tanstack/react-router'
import { variant, variantDescriptions } from '../variant'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <section>
      <h1>TanStack Router Activity caching</h1>
      <p>
        Variant <strong>{variant}</strong>: {variantDescriptions[variant]}
      </p>
      <p>
        Navigate with the sidebar and watch the HUD (bottom right): click→paint
        time, JS time, real mounts vs. reveals, effect runs and DOM size. Use
        the variant switcher to compare configurations, and “Run A/B nav loop”
        for a repeatable benchmark.
      </p>
    </section>
  )
}
