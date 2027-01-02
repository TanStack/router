---
'@tanstack/start-client-core': patch
---

Compose server function middleware and server function validator outputs instead of passing each validator only the previous validator's output. Each validator now sees the original input with earlier validated fields applied, so validators that pick or transform fields no longer hide fields validated by earlier middleware from later validators.
