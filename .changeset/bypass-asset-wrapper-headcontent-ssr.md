---
'@tanstack/react-router': patch
---

Reduce server rendering work for `<HeadContent>`, `<Scripts>`, and `<Asset>` by rendering tags directly without client hooks or per-tag React keys.
