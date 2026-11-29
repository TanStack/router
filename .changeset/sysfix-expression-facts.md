---
'@tanstack/router-utils': patch
'@tanstack/start-plugin-core': patch
---

- An import of a CommonJS `.js` file that `allowImport` allows keeps the file's default export when the importer reads the module whole (`import * as m`).
