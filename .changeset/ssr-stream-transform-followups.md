---
'@tanstack/router-core': patch
---

Omit the TanStack Router SSR stream boundary `<script>` tag when serialization is already complete at `<Scripts />` render time, call `setRenderFinished()` before arming the serialization timeout so synchronous completion avoids timer allocation, and add an O(1) tail-byte lookup in `getExactBytesPrefixAtEnd`.
