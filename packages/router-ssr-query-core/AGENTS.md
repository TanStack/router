# SSR query integration

Register QueryClient teardown at SSR attachment, before loading/dehydration can fail. The transport subscribes after initial dehydration. Render completion unsubscribes and sends the pending queries. Request cleanup drops them and clears the QueryClient, including late dehydration results; preserve these distinct lifecycles in `tests/index.test.ts`.

Never send queries through a `ReadableStream`: its browser code is part of every document, and releasing its reader can freeze WebKit pages (#8795). No e2e suite runs WebKit, so nothing catches this.

For query retention or cleanup changes, enable the GC tests that normal unit runs skip. `RUN_SSR_GC_TESTS=1` configures forked workers with exposed GC. Bypass Nx cache so a previous run with the gate disabled cannot count as validation.

```sh
RUN_SSR_GC_TESTS=1 CI=1 NX_DAEMON=false pnpm nx run-many -p @tanstack/router-ssr-query-core -t test:unit --skipRemoteCache --skipNxCache -- tests/index.test.ts
```
