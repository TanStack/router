---
'@tanstack/react-start-rsc': patch
---

Fix server components that pass a byte stream to a client component during SSR. The stream arrived empty in the browser, or hydration failed with React error #412.
