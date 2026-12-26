---
'@tanstack/router-ssr-query-core': patch
'@tanstack/react-router-ssr-query': patch
'@tanstack/solid-router-ssr-query': patch
---

Free the router of a finished server request without waiting for a major garbage collection, also in apps that use the Query integration. The query client itself still waits for one, because each of its fetched queries refers to it.
