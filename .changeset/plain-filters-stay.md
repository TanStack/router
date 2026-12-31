---
'@tanstack/router-core': patch
---

Objects inside of the search and the params stay ordinary objects when a navigation changes only a part of them. `filter.hasOwnProperty('color')` no longer throws after such a navigation.
