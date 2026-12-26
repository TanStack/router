---
'@tanstack/router-core': patch
---

Fix deferred data in React that never reached the browser when streamed Suspense content contained a `<script>` inside `<template>` or `<noscript>`.
