---
'@tanstack/react-router': minor
'@tanstack/router-core': minor
'@tanstack/solid-router': minor
'@tanstack/start-server-core': minor
'@tanstack/vue-router': minor
---

Add an experimental `ssr.streaming` policy to TanStack Router and TanStack Start. Choose whether to send an early page shell or wait for the framework to finish rendering, using the request and loaded route matches. Requests without an explicit choice keep the bot-aware default.

The Vue streaming handler now sends completed HTML without waiting for unrelated deferred hydration data, including for bots. If serialization fails after the response starts, the response body reports the error.
