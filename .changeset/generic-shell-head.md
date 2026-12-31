---
'@tanstack/router-core': patch
---

Leave the `head`, `scripts` and `headers` of the page at `/` out of the shell of SPA mode. The host sends the shell for every URL, so each page had the title of `/` at first and kept its description and canonical link. The shell now only has the tags of the root route, as documented.
