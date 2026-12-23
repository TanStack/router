---
'@tanstack/react-router': patch
'@tanstack/router-core': patch
---

Avoid forwarding every React SSR chunk through an extra stream when waiting for a complete page, including the default for bots.
