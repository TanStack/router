---
'@tanstack/start-plugin-core': patch
---

`<ClientOnly>` with an explicit `children` prop (`<ClientOnly fallback={…} children={…} />`) now renders only its fallback on the server, like children written between the tags: the server no longer runs or imports the children.
