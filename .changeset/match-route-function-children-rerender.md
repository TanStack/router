---
'@tanstack/react-router': patch
---

Stop `MatchRoute` function children from rendering their content again while the match result has not changed, such as during a navigation away from the matched route.
