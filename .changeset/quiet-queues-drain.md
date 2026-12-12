---
'@tanstack/react-router': patch
---

Fix a memory leak where every navigation left a React update holding the
router in `Matches`' state queue. The router is now stored in that state only
until it is there, so long-lived SPAs no longer accumulate one update per
navigation.
