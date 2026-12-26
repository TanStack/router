---
'@tanstack/router-core': patch
'@tanstack/router-ssr-query-core': patch
'@tanstack/react-router-ssr-query': patch
'@tanstack/solid-router-ssr-query': patch
'@tanstack/vue-router-ssr-query': patch
---

Send queries that load during server rendering without a `ReadableStream`. Every server-rendered page of an app with the Query integration gets about 1.9 kB smaller (0.7 kB compressed). This also fixes pages that could freeze right after loading in Safari and other WebKit browsers.

An error from `shouldDehydrateQuery`, `serializeData` or `deserializeData` for one of these queries no longer stops the ones that load later.
