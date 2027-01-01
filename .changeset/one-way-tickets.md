---
'@tanstack/react-router': major
---

`<Navigate>` navigates once, when it is mounted, like in Solid.

It used to navigate again whenever its parent rendered, which cancelled the navigation that was still loading and started it again. A parent that reads the router state, for example with `useLocation()`, never stopped.

`<Navigate to={next} />` no longer navigates when only `next` changes. Give it a `key` for that: `<Navigate key={next} to={next} />`.
