---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
---

Server-rendered pages no longer end with a `$_TSR.e()` script. The browser detects the end of the document itself.

With the Query integration, React pages finish as soon as nothing is suspended, and string rendering returns a plain string unless deferred data is still loading. A query that a component starts without suspending on it is only sent if it has settled by then.
