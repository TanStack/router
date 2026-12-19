---
'@tanstack/router-core': patch
---

Honor redirects from failed layout imports during server rendering and hydration. Run root guards before loading a missing URL's fallback, and preserve client guard context in hydrated fallbacks.
