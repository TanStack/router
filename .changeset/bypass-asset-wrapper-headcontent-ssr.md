---
'@tanstack/react-router': patch
---

Render server-side head tags (`<title>`, `<meta>`, `<link>`, `<style>`, `<script>`) directly in `<HeadContent>` (and `HeadContent.dev`) and `<Asset>` via `renderServerAsset` during SSR instead of mounting `<Asset>`, `<InlineCssStyle>`, and `<Script>` hook wrappers or serializing `JSON.stringify(tag)` keys on the server.
