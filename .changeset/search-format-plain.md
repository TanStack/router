---
'@tanstack/router-core': minor
---

Add a `search.format` router option. `format: 'plain'` keeps search param values as plain strings: no JSON parsing, no number/boolean inference and no quoting of numeric strings. `parseSearchWith` and `stringifySearchWith` accept `null` to skip (de)serialization, and `parseSearchWith`/`decode` accept `{ inferTypes: false }`.
