---
'@tanstack/router-utils': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Dev servers:

- Vite: after a `tsr.config.json` edit, saving any file that is not a route file no longer turns every route module into a plain module (no route HMR handling or code splitting) until a route file is saved: the edit regenerates the routes with the new configuration.
- Vite: a module compiled while a file it imports was missing (created later, or removed and created again by a `git stash` and `pop` or a checkout and back) is compiled against the file once it exists. Start's compiler kept the import unresolved until a restart, so what the module imports from it (a server function builder, for example) was not recognised.
- A Vite dev server without HMR (`server.hmr: false`, as Vitest runs one) tells Start's compiler about file changes: a module whose import became (or stopped being) a server function builder kept its old compile, with the handler's code in the client module, until a restart.
- Vite: deleting a nested `package.json` whose `imports` or `exports` a module resolved through rebuilds that module in the client and in SSR. When the parent package's mapping pointed the import at a server function builder (or away from one), the old compile stayed until a restart.
