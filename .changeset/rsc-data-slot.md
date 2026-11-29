---
'@tanstack/react-start-rsc': patch
---

A renderable server component payload with a slot named `data` (`renderServerComponent({ data: <p /> })`) renders that slot; `{payload.data}` threw "Objects are not valid as a React child".
