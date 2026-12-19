---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
'@tanstack/start-client-core': patch
'@tanstack/start-plugin-core': patch
---

Keep dev SSR styles until HMR makes them stale, and load CSS for split `<Hydrate>` boundaries in Vite dev.

Previously `HeadContent` removed the `/@tanstack-start/styles.css` link as soon as the app hydrated, causing server-rendered content whose module had not loaded yet (such as `React.lazy` components or deferred `<Hydrate>` boundaries) to lose styles in development. In Vite dev, files with compiler-split `<Hydrate>` boundaries now also load a virtual CSS import for those boundaries' stylesheets so unhydrated boundaries such as `<Hydrate when={never()}>` stay styled after HMR removes the dev SSR stylesheet.
