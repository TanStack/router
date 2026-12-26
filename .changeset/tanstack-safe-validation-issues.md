---
'@tanstack/router-core': patch
'@tanstack/start-client-core': patch
---

Safely serialize Standard Schema validation issues without throwing on non-serializable values like BigInt, Symbol, Map, or Set. The shared `formatStandardSchemaIssues` helper preserves issue messages and paths while treating `__proto__` as a literal key. Used by both search param validation in router-core and server function validation in start-client-core.
