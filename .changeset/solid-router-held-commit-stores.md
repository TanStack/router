---
'@tanstack/solid-router': patch
---

Keep reactive store reads on Solid signals and memos during held transitions instead of retiring a shared `dirty` shadow globally, preventing `router.stores.matches` from mixing committed match IDs with `undefined` departed match entries.
