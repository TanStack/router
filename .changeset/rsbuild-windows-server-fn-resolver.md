---
'@tanstack/start-plugin-core': patch
---

Rsbuild on Windows: server functions that only server code calls (for example from `createIsomorphicFn().server()`) no longer throw "Server function info not found" during SSR. The SSR build now finds the server function resolver module to rebuild regardless of path separators.
