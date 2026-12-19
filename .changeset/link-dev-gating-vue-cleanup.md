---
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Gate Link preload warnings (and Vue's missing-router warning) behind `process.env.NODE_ENV !== 'production'` while keeping preload errors visible, and deduplicate Vue Link prop and event handling to reduce client bundle size.
