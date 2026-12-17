import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { Link } from '@tanstack/react-router/future'
import { focus, hover, preloadPlan } from '@tanstack/react-router/triggers'
import * as React from 'react'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <div className="p-2">
      <h3>Welcome Home!</h3>
      <ClientOnly>
        <Link
          to="/posts"
          preload={preloadPlan({ code: focus(), data: hover() })}
        >
          Browse articles
        </Link>
      </ClientOnly>
    </div>
  )
}
