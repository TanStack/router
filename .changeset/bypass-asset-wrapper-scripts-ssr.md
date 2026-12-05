---
'@tanstack/react-router': patch
---

Render server-side body `<script>` elements directly in `<Scripts>` instead of mounting `<Asset>` and `<Script>` wrappers during SSR, and return early on the server branch of `<Script>` before client hooks run.
