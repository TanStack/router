---
'@tanstack/start-client-core': patch
---

Fix server-function responses that fail with "Cannot perform Construct on a detached ArrayBuffer" when the reader of a raw stream transfers its chunks. React does this with a byte stream that a server component passes to a client component.
