---
'@tanstack/vue-router': patch
---

Accept the switches of a `<Link>` without a value in templates. `<Link to="/posts" replace>` added a history entry and `<Link to="/posts" disabled>` stayed active, because Vue passed them as an empty string. This applies to `replace`, `disabled`, `resetScroll`, `hashScrollIntoView`, `startTransition`, `viewTransition`, `ignoreBlocker` and `reloadDocument`.
