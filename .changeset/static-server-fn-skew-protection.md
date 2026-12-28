---
'@tanstack/start-static-server-functions': patch
'@tanstack/start-client-core': patch
---

Send the deployment ID with static server function requests, so skew protection routes them to the deployment that served the page.
