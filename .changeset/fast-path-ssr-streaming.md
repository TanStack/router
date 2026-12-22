---
'@tanstack/router-core': patch
'@tanstack/vue-router': patch
---

Keep TanStack Router SSR streaming on the fast path while waiting for late hydration scripts, skip interior `</script>` scanning when nothing is queued, accelerate boundary/close scanning with native `Buffer.indexOf` and a sync-first stream pull loop, and copy per-request `DOCTYPE` bytes in Vue SSR streaming.
