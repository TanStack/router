---
'@tanstack/solid-router': patch
---

Fix returning to a route while another route's suspended render is pending so the URL, visible route, match state, and navigation status stay synchronized.
