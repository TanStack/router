---
'@tanstack/start-plugin-core': patch
---

Register dev route entries, dev CSS modules, server entry, and compiler-loaded modules with Vite 8.4's `environment.addSafeModule` when available so `/@tanstack-start/styles.css` and dev transforms work under `server.fs: { strict: 'extended', allow: [] }`.
