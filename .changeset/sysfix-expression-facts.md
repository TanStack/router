---
'@tanstack/router-utils': patch
'@tanstack/start-plugin-core': patch
---

- An import of a CommonJS `.js` file that `allowImport` allows keeps the file's default export when the importer reads the module whole (`import * as m`).
- A namespace re-export of a denied module (`export * as ns from './secret.server'`) is a mock of the module's exports, without a spurious `ns` export.
- An env-only or isomorphic fn whose implementation is a nested `new` without arguments (`createServerOnlyFn(new new Factory)()`) is called or read as the constructed value again.
