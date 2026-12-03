---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
---

- Omit the TanStack Router SSR stream boundary `<script>` tag when serialization is already complete at `<Scripts />` render time.
- Call `setRenderFinished()` before arming the serialization timeout so synchronous completion avoids timer allocation.
- Add an O(1) tail-byte lookup in `getExactBytesPrefixAtEnd`.
- Await `stream.allReady` before creating the router stream transform for bot requests in `renderRouterToStream` so resolved `<Suspense>` content is inlined instead of flushed as fallback `<template>` and `$RC` patch scripts.
