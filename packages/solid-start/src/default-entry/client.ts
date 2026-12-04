import { createComponent, hydrate } from 'solid-js/web'
import { StartClient, hydrateStart } from '@tanstack/solid-start/client'

// No JSX: this file resolves outside the app's Vite root, where Vite's
// dependency scan doesn't apply the app's Solid JSX settings.
hydrateStart().then((router) => {
  hydrate(() => createComponent(StartClient, { router }), document)
})
