---
'@tanstack/router-core': patch
---

`validateSearch` gets an ordinary object when a navigation or redirect uses `href`. A validator that calls `search.hasOwnProperty()` failed there without a message, and its defaults were missing in the URL
