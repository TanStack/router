---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
---

- Omit the TanStack Router SSR stream boundary `<script>` tag when serialization is already complete at `<Scripts />` render time.
- Call `setRenderFinished()` before arming the serialization timeout so synchronous completion avoids timer allocation.
- Add an O(1) tail-byte lookup in `getExactBytesPrefixAtEnd`.
- Defer the first React readable-stream pull until `stream.allReady` settles for bot requests in `renderRouterToStream` while keeping `transformReadableStreamWithRouter` as the single lifecycle owner (preserving one lifetime budget and prompt hydration failure/abort/cleanup while inlining resolved `<Suspense>` content without fallback `<template>` or `$RC` patch scripts).
