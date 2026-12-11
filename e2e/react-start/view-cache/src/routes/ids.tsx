import { useId } from 'react'
import { Outlet, createFileRoute } from '@tanstack/react-router'

export function Id({ name }: { name: string }) {
  return <i data-testid={`id-${name}`}>{useId()}</i>
}

export const Route = createFileRoute('/ids')({
  component: () => (
    <section data-testid="ids-view">
      <Id name="layout" />
      <Outlet />
    </section>
  ),
  notFoundComponent: () => <Id name="not-found" />,
})
