import {
  ClientOnly,
  Link,
  Outlet,
  createFileRoute,
} from '@tanstack/react-router'

export const Route = createFileRoute('/managed-scripts')({
  head: () => ({
    scripts: [
      { src: '/managed.js?layout-head' },
      {
        id: 'managed-head',
        children: 'window.recordScript?.("head", document.currentScript.nonce)',
      },
    ],
  }),
  scripts: () => [
    { src: '/managed.js?layout-body' },
    {
      id: 'managed-body',
      children: 'window.recordScript?.("body", document.currentScript.nonce)',
    },
  ],
  component: ManagedScripts,
})

function ManagedScripts() {
  return (
    <>
      <ClientOnly>
        <span data-testid="managed-scripts-hydrated" hidden />
      </ClientOnly>
      <Link to="/managed-scripts/child">Add scripts</Link>
      <Link to="/">Leave layout</Link>
      <Outlet />
    </>
  )
}
