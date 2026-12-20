---
'@tanstack/react-start-client': patch
---

Skip client hydration setup when server-rendering React `interaction()`, `idle()`, `media()` and `condition()` boundaries. A `condition()` callback now runs only on the client.
