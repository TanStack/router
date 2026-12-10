import { Link, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/prerender-source')({
  component: () => (
    <section>
      <h1>Prerender source</h1>
      <Link to="/prerender-target" preload="render">
        Render-preloaded target
      </Link>
    </section>
  ),
})
