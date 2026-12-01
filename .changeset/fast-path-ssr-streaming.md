---
'@tanstack/router-core': patch
---

Keep TanStack Router SSR streaming on the fast path while waiting for late hydration scripts, skip interior `</script>` scanning when nothing is queued, and accelerate boundary/close scanning with native `Buffer.indexOf` and a sync-first stream pull loop.
