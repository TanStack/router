---
'@tanstack/react-router': patch
---

Keep a caller-supplied `role` on disabled links instead of overwriting it with `role="link"`. The default is now only applied when no role was provided.
