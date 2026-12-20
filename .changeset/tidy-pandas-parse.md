---
'@tanstack/router-core': patch
---

Fail SSR hydration output when the initial serialized script does not parse, instead of sending a page whose hydration script is invalid JavaScript.
