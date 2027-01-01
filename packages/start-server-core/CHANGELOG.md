# @tanstack/start-server-core

## 2.0.0-next.0

### Major Changes

- [#9507](https://github.com/TanStack/router/pull/9507) [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58) - TanStack Router and TanStack Start v2.

### Patch Changes

- Updated dependencies [[`778eaf0`](https://github.com/TanStack/router/commit/778eaf0d0d1e4021cb1e270679f150ec0144ca39), [`4de16eb`](https://github.com/TanStack/router/commit/4de16ebc94e56efe18de6564181f503bcdb27698), [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58), [`572cb8e`](https://github.com/TanStack/router/commit/572cb8e9e21ce9300aa94124b5f2860899baa796)]:
  - @tanstack/router-core@2.0.0-next.0
  - @tanstack/history@2.0.0-next.0
  - @tanstack/start-client-core@2.0.0-next.0
  - @tanstack/start-storage-context@2.0.0-next.0

## 1.170.1

### Patch Changes

- [#9367](https://github.com/TanStack/router/pull/9367) [`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9) - Build with `tsdown` instead of Vite. The public JavaScript and type exports stay the same.

- Updated dependencies [[`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9)]:
  - @tanstack/history@1.162.6
  - @tanstack/router-core@1.173.1
  - @tanstack/start-client-core@1.170.42
  - @tanstack/start-storage-context@1.167.44

## 1.170.0

### Minor Changes

- [#7714](https://github.com/TanStack/router/pull/7714) [`1739ee6`](https://github.com/TanStack/router/commit/1739ee61df3194adccca4d48a66b0dfcb45291ed) - Add an experimental `ssr.streaming` policy to TanStack Router and TanStack Start. Choose whether to send an early page shell or wait for the framework to finish rendering, using the request and loaded route matches. Requests without an explicit choice keep the bot-aware default.

  The Vue streaming handler now sends completed HTML without waiting for unrelated deferred hydration data, including for bots. If serialization fails after the response starts, the response body reports the error.

### Patch Changes

- [#9210](https://github.com/TanStack/router/pull/9210) [`59b7e47`](https://github.com/TanStack/router/commit/59b7e473607ec03597d8cd48c5c7dc069e49f4ba) - Avoid copying inline CSS that a request opts out of and transform CSS URLs directly in the request's cloned manifest.

- [#9120](https://github.com/TanStack/router/pull/9120) [`0040662`](https://github.com/TanStack/router/commit/00406620b20b0cbce778da6bedda6bf2421d6bb3) - Update `seroval` to `^1.8.3` and `seroval-plugins` to `^1.8.0`.

- [#9219](https://github.com/TanStack/router/pull/9219) [`3dccbbc`](https://github.com/TanStack/router/commit/3dccbbc9df612fda7d26756f5d55ae8ac7253c37) - Reduce per-request work when TanStack Start collects static Early Hints for scripts and stylesheets.

- [#9209](https://github.com/TanStack/router/pull/9209) [`8d51c04`](https://github.com/TanStack/router/commit/8d51c04e2fe750edd1ea3ea15fe3485ad44145f9) - Reduce per-request allocations when TanStack Start appends unfiltered response Link headers without an Early Hints callback.

- [#9261](https://github.com/TanStack/router/pull/9261) [`ede75be`](https://github.com/TanStack/router/commit/ede75be002a6fdf18a056845b77500d45d35d802) - Reduce temporary allocations when combining route headers for server-rendered responses.

- [#9215](https://github.com/TanStack/router/pull/9215) [`5fea98e`](https://github.com/TanStack/router/commit/5fea98e09e286d053f341d6d7b09ada22ea4ec83) - Avoid unnecessary promises when TanStack Start transforms asset URLs synchronously during SSR.

- [#9221](https://github.com/TanStack/router/pull/9221) [`b78139e`](https://github.com/TanStack/router/commit/b78139e28f16b8cc257ef9e102b49e9007015e3e) - Skip an unnecessary promise and wait when TanStack Start creates a router synchronously for server routes, document rendering, or redirects.

- Updated dependencies [[`942ccc4`](https://github.com/TanStack/router/commit/942ccc45d5d47ecf383b39fc55904af72eab3056), [`b470189`](https://github.com/TanStack/router/commit/b470189e214885a800f01460f0593b0cbf9b025e), [`0040662`](https://github.com/TanStack/router/commit/00406620b20b0cbce778da6bedda6bf2421d6bb3), [`4bfe764`](https://github.com/TanStack/router/commit/4bfe764d73f402bb4600ce11d662a203159a1428), [`303725d`](https://github.com/TanStack/router/commit/303725d541469e606d594668fa664c202c43ca55), [`cf22d3f`](https://github.com/TanStack/router/commit/cf22d3f18ca52f967a08e1823cdf0612bcf38cf0), [`f6fff0a`](https://github.com/TanStack/router/commit/f6fff0ae3b1ad3a673d707631118da9022810bc2), [`5f653de`](https://github.com/TanStack/router/commit/5f653de7251d27e31737b36735ea93a15af89f85), [`1d19681`](https://github.com/TanStack/router/commit/1d19681b89bbbcfcf21d58e32051f9e0ee523faa), [`1739ee6`](https://github.com/TanStack/router/commit/1739ee61df3194adccca4d48a66b0dfcb45291ed), [`94e806f`](https://github.com/TanStack/router/commit/94e806f27baf390ccce70662980f2119a8fc418b), [`0bd6ca6`](https://github.com/TanStack/router/commit/0bd6ca632bc1b200024c89adc645d24e56d94178), [`3135a49`](https://github.com/TanStack/router/commit/3135a4989a26f8d8bb00d0638ff17f0fbc05f2b6), [`9e73876`](https://github.com/TanStack/router/commit/9e738761fb5c23dd9423ceb4ca5b61fde68e36b2), [`284823d`](https://github.com/TanStack/router/commit/284823d65a419a86b49c8ed8b380c7e91be07c9b), [`c184cce`](https://github.com/TanStack/router/commit/c184cceb2eba3fdecc6e12fccc419c3e4de065e4), [`546da23`](https://github.com/TanStack/router/commit/546da23625b306888d915f49835b4c8cb5f0084b), [`cf64f1f`](https://github.com/TanStack/router/commit/cf64f1f379040f538526fc582363ac52db935076), [`ede75be`](https://github.com/TanStack/router/commit/ede75be002a6fdf18a056845b77500d45d35d802), [`e7fc948`](https://github.com/TanStack/router/commit/e7fc948baeb90ee4e1769cb42694ab4e16d6175b), [`dcfb187`](https://github.com/TanStack/router/commit/dcfb187c5ba841fd3404fa56dfb3cfd5b0bb15e6), [`0e69851`](https://github.com/TanStack/router/commit/0e6985197296b7a6a0a66ff5b52e78bff5643be0), [`50f9be6`](https://github.com/TanStack/router/commit/50f9be67b882cf4922cec9e9f0bef099dd237920), [`46f038e`](https://github.com/TanStack/router/commit/46f038ee1c5e6f77e405ab988379bd10e172ef7e), [`3b01780`](https://github.com/TanStack/router/commit/3b01780f2ac1def011fdcc57a46355d5f887b9e3), [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5), [`68ea0b6`](https://github.com/TanStack/router/commit/68ea0b6e3a8463d1f51433a7529f5f95ee296dd4), [`7c9765c`](https://github.com/TanStack/router/commit/7c9765c3c1f987869afc703b1ccbf5d0cbc7c726), [`f116a07`](https://github.com/TanStack/router/commit/f116a075d0904327097b9cd2d32f8038f5292069), [`592d53f`](https://github.com/TanStack/router/commit/592d53fe1797443fc259e065e520eb6598b1d692), [`4bfb1c1`](https://github.com/TanStack/router/commit/4bfb1c1b6d292ddd9964dcf817f16bb83bcac914), [`aa1564a`](https://github.com/TanStack/router/commit/aa1564ae045938f5796bb3e25ea4b7ee0bf3b93d), [`bb4ea03`](https://github.com/TanStack/router/commit/bb4ea031b7a35eb2b518bdcc4244d05d16f04f0c), [`8ebfa6c`](https://github.com/TanStack/router/commit/8ebfa6cda65e23440933fe59cd405d8eed6d266b), [`ec04b1f`](https://github.com/TanStack/router/commit/ec04b1f65bb3b28ae033d6d8232ec4de90d26eb1), [`55735fc`](https://github.com/TanStack/router/commit/55735fceb7932fb8c5687ac109e701ec965d8630), [`74e7c4d`](https://github.com/TanStack/router/commit/74e7c4d868eac78bdef92142694e01c8daa4e0cf), [`0637827`](https://github.com/TanStack/router/commit/06378277c90a3df9fa68e01c3c28289a9a792a8a), [`de1c093`](https://github.com/TanStack/router/commit/de1c093ce4a078fdbfcc5b749c42b60c6c7c849d), [`af05206`](https://github.com/TanStack/router/commit/af05206649cff91d3aaa41819c6a0884cb1b9347)]:
  - @tanstack/router-core@1.173.0
  - @tanstack/start-client-core@1.170.41
  - @tanstack/start-storage-context@1.167.43

## 1.169.46

### Patch Changes

- Updated dependencies [[`53169f5`](https://github.com/TanStack/router/commit/53169f5942f6b8d4461a95dd34d0f4a73851d078), [`7d3d3ca`](https://github.com/TanStack/router/commit/7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe)]:
  - @tanstack/router-core@1.172.0
  - @tanstack/start-client-core@1.170.40
  - @tanstack/start-storage-context@1.167.42

## 1.169.45

### Patch Changes

- [#8670](https://github.com/TanStack/router/pull/8670) [`32a3360`](https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c) - Reference agent skills in other packages by their `intent load` identifier (`@tanstack/<package>#<skill>`) instead of relative file links that break once packages are installed.

- Updated dependencies [[`32a3360`](https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c)]:
  - @tanstack/router-core@1.171.39
  - @tanstack/start-client-core@1.170.39
  - @tanstack/start-storage-context@1.167.41

## 1.169.44

### Patch Changes

- [#8212](https://github.com/TanStack/router/pull/8212) [`18154b1`](https://github.com/TanStack/router/commit/18154b1c45454a70aa77e9d6d27c8a6e0733d031) - Render generated script preloads (`modulepreload`, or `preload as="script"` for IIFE output) with `fetchPriority="low"` and forward it into static Early Hints, so they no longer compete with render-blocking stylesheets, fonts and images.

- Updated dependencies [[`18154b1`](https://github.com/TanStack/router/commit/18154b1c45454a70aa77e9d6d27c8a6e0733d031)]:
  - @tanstack/router-core@1.171.38
  - @tanstack/start-client-core@1.170.38
  - @tanstack/start-storage-context@1.167.40

## 1.169.43

### Patch Changes

- [#8710](https://github.com/TanStack/router/pull/8710) [`71d9694`](https://github.com/TanStack/router/commit/71d9694da6346fbece2cda4ecde92b0b12a7ee08) - Update `fetchdts` to `^0.2.0`. The typed request and response header helpers keep the same header names and value types.

## 1.169.42

### Patch Changes

- [#8451](https://github.com/TanStack/router/pull/8451) [`740b0ce`](https://github.com/TanStack/router/commit/740b0ce17737d1f7398740136acdbeabe80df7d8) - Skip request middleware bookkeeping when no request middleware is configured, and stop copying serialization adapters when the router adds none.

  Server route handlers and route middleware now receive the router's decoded pathname, the same one used for route matching. Characters that would change how the path is read, such as `%2F`, `%3F`, and `%23`, stay encoded.

- [#8441](https://github.com/TanStack/router/pull/8441) [`d6ba115`](https://github.com/TanStack/router/commit/d6ba115d5751c75e20943f0062577cf17b446d82) - Reuse the parsed request location during SSR instead of repeating input rewrites. Match server routes against the app router's parsed pathname while preserving encoded pathnames for server handlers and middleware.

- Updated dependencies [[`740b0ce`](https://github.com/TanStack/router/commit/740b0ce17737d1f7398740136acdbeabe80df7d8), [`d6ba115`](https://github.com/TanStack/router/commit/d6ba115d5751c75e20943f0062577cf17b446d82)]:
  - @tanstack/start-storage-context@1.167.39
  - @tanstack/router-core@1.171.37
  - @tanstack/start-client-core@1.170.37

## 1.169.41

### Patch Changes

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Return 400 Bad Request for malformed percent-encoded request pathnames before running server entry callbacks. Preserve valid encoded paths and query handling.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Reduce request middleware overhead, reuse loaded entries and transport header requirements, and avoid unnecessary URL normalization for server functions. Preserve response helper writes made during body cancellation and SSR cleanup.

  Avoid allocating absent middleware headers and reply context, and construct RPC redirects with their final response state. Preserve middleware accessor evaluation and the documented undefined value for absent `sendContext`.

  Reduce synchronous server-function response overhead while preserving cancellation cleanup and middleware response mutations.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Keep streaming a page when request middleware returns a response that reads the page body, such as a copy made through a wrapped global `Response`, a copy in Bun, or a body piped through a transform. Start now disposes a replaced page stream only when nothing reads it. `transferResponseBodyOwnership` is removed: return the derived response directly.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Let request middleware read the body of a `HEAD` response, and strip it when the response leaves the pipeline. Start no longer applies `Content-Encoding`, `Content-Length`, or other framing headers set through response helpers to error bodies and serialized server-function replies that it builds itself. A response that middleware assigns to `result.response` is now disposed when the middleware returns another response.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Remove the built-in `useSession` API. Applications choose a session library, such as iron-session, and save or destroy sessions explicitly before returning or redirecting. Connect a cookie adapter through `getCookie` and `setCookie`, or append serialized cookies with `appendResponseHeader('set-cookie', cookie)`. Existing session cookies require a deliberate migration or signing in again with a new cookie name.

  `createServerEntry` keeps the complete callback, including custom error handling, inside the request context and converts errors that escape it. The built-in entry still converts errors automatically. Raw `createStartHandler` handlers now rethrow the original error. For custom reporting, catch inside `createServerEntry`, then rethrow for default conversion or return `handleStartError(error)` to preserve response-helper status, headers, and cookies. Return an explicit `Response` when choosing a custom error payload.

  Response helpers now apply consistently across server routes, SSR, server functions, redirects, errors, and middleware response replacements. Helper setters override returned values; cookie helpers preserve independent cookies and replace matching cookie identities. Use `appendResponseHeader('set-cookie', cookie)` when adding a serialized cookie without replacing other cookies. Changed responses receive copied headers and reuse the body stream, so applications should inspect the response returned by Start rather than relying on mutation of the original response.

- Updated dependencies [[`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`550f478`](https://github.com/TanStack/router/commit/550f47881070c0558a87e1acce7f38fbc85b9549), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5)]:
  - @tanstack/router-core@1.171.36
  - @tanstack/start-storage-context@1.167.38
  - @tanstack/start-client-core@1.170.36

## 1.169.40

### Patch Changes

- Updated dependencies [[`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb), [`dfe3dea`](https://github.com/TanStack/router/commit/dfe3dea88a28400db1677111e2b15ae7914782c2), [`663282b`](https://github.com/TanStack/router/commit/663282b0ebbc494aee3595ed95867ee29d01938e)]:
  - @tanstack/history@1.162.5
  - @tanstack/router-core@1.171.35
  - @tanstack/start-client-core@1.170.35
  - @tanstack/start-storage-context@1.167.37

## 1.169.39

### Patch Changes

- [#8573](https://github.com/TanStack/router/pull/8573) [`d521abd`](https://github.com/TanStack/router/commit/d521abd71c69f1ff010bb3def4d417cb5fa058cb) - Align server function request and response handling.

- Updated dependencies [[`d521abd`](https://github.com/TanStack/router/commit/d521abd71c69f1ff010bb3def4d417cb5fa058cb)]:
  - @tanstack/router-core@1.171.34
  - @tanstack/start-client-core@1.170.34
  - @tanstack/start-storage-context@1.167.36

## 1.169.38

### Patch Changes

- [#8297](https://github.com/TanStack/router/pull/8297) [`488d046`](https://github.com/TanStack/router/commit/488d046a907d330429e2c807ef95326dad87480f) - Update `seroval` and `seroval-plugins` from 1.6.2 to 1.6.7. This picks up the typed array length guard, the `maxBase64Length` and `compactArrayBufferViews` options, and the `isStream` export.

- [#8434](https://github.com/TanStack/router/pull/8434) [`e81845f`](https://github.com/TanStack/router/commit/e81845ff1e4fc66d4e4a87f086be65906f7adb94) - Apply route path parameter parsers, including parent-route parsers, before invoking server route handlers so runtime parameters agree with their inferred types.

- Updated dependencies [[`488d046`](https://github.com/TanStack/router/commit/488d046a907d330429e2c807ef95326dad87480f), [`0c1b5e3`](https://github.com/TanStack/router/commit/0c1b5e38de71b7e81bbf1fd81c73ee0cd68ffe47), [`3cdd1af`](https://github.com/TanStack/router/commit/3cdd1af04b3e2d6f777797ee7bddf285318dd9d2), [`76a7c0b`](https://github.com/TanStack/router/commit/76a7c0bfadb42d5f7fe7b9e1748acc7333178c91)]:
  - @tanstack/router-core@1.171.33
  - @tanstack/start-client-core@1.170.33
  - @tanstack/start-storage-context@1.167.35

## 1.169.37

### Patch Changes

- Updated dependencies [[`cecae54`](https://github.com/TanStack/router/commit/cecae5440b8edaea77c5448fe3d74bbd20fe10a4), [`0103578`](https://github.com/TanStack/router/commit/01035782e53af9b929c784b94ddd64b95efb89c7), [`ce10dcd`](https://github.com/TanStack/router/commit/ce10dcd4d9d3d23738744e453205aad5c6dbd716), [`84936cc`](https://github.com/TanStack/router/commit/84936cc04530bba11059c57b293a794922bbc5aa), [`bbd2336`](https://github.com/TanStack/router/commit/bbd2336b8446de3f7dd85070895e7cf43980183e)]:
  - @tanstack/router-core@1.171.32
  - @tanstack/start-client-core@1.170.32
  - @tanstack/start-storage-context@1.167.34

## 1.169.36

### Patch Changes

- [#8204](https://github.com/TanStack/router/pull/8204) [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26) - Stream large deferred SSR hydration payloads through a backpressure-aware router transport, fail known setup errors before response creation, and close cancelled or expired transforms safely.

  Start now cancels discarded middleware and HEAD response bodies, including plain streams and derived branches.

  Server-function raw streams share one ordered response. Arbitrary or sequential consumption can require potentially unbounded buffering of unread data on the client. Cancelling one raw stream discards it locally, while aborting the whole call cancels the response and server work. Consume streams concurrently, cancel unused streams promptly, or use separate calls when independent backpressure is required. A raw stream that exceeds its unread-byte limit now fails alone; sibling streams and the JSON result keep flowing.

  The JSON wire shape of a `RawStream` server-function argument changed. Clients and servers must run matching versions for requests that pass a `RawStream`.

  The frame-protocol constants (`FRAME_TYPE_*`, `MAX_FRAME_PAYLOAD_SIZE`, `MAX_FRAMED_STREAMS`) moved from the `@tanstack/start-client-core` root to the `@tanstack/start-client-core/client-rpc` subpath.

  Router requests whose `Accept` header allows neither `text/html` nor `*/*` now receive `406 Not Acceptable` instead of `500`.

  Framework adapters share the body `<Scripts>` composition (`getSsrBodyScriptParts`, `composeSsrBodyScripts`) and the eager HTML response wrapper (`renderSsrHtmlResponse`) from `@tanstack/router-core`.

  Solid SSR now emits one document type and renders late lazy errors through route boundaries. A Solid `<Await>` without a `fallback` no longer holds the streamed shell; it renders inside the nearest `<Suspense>` boundary like React and Vue, and now renders falsy resolved values.

  Static server functions decode cached `RawStream` values with the client deserializer plugins.

  SSR Query integrations now keep request cleanup and stream ownership aligned with the router lifecycle.

- Updated dependencies [[`bc80866`](https://github.com/TanStack/router/commit/bc80866f6d6eb3e6f152ee3682eb783c96403e83), [`e561fa1`](https://github.com/TanStack/router/commit/e561fa1d7118e3d29267cc3b6ce1130d6581f387), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26), [`a1c8d1a`](https://github.com/TanStack/router/commit/a1c8d1aa759c227eae9601a030321ac4c53c24bd), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26), [`a0b2ad9`](https://github.com/TanStack/router/commit/a0b2ad99aee64af08d16b0e4ff26b3ba42a99f0a), [`1ca361b`](https://github.com/TanStack/router/commit/1ca361ba52a627d2f76ab33323bd83d1d0aa65a3)]:
  - @tanstack/router-core@1.171.31
  - @tanstack/start-client-core@1.170.31
  - @tanstack/start-storage-context@1.167.33

## 1.169.35

### Patch Changes

- [#8354](https://github.com/TanStack/router/pull/8354) [`9872d2a`](https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244) - Use lightweight request history for SSR and make server navigation a no-op. Use redirect() to issue HTTP redirects. Server hrefs use the same normalization as browser history to handle protocol-relative URLs and control characters.

- Updated dependencies [[`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`b747fb8`](https://github.com/TanStack/router/commit/b747fb8891b3347b1ffdfe0fa81e7d15049cb776), [`6cfb1e8`](https://github.com/TanStack/router/commit/6cfb1e8b564be282584765352250bf61747895ed), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`8fff7fa`](https://github.com/TanStack/router/commit/8fff7fa1f2e6f061916b0bf5e0ec486b2e732f94), [`f021f6d`](https://github.com/TanStack/router/commit/f021f6d1c6dce6c9b54d70766f1d636d8fd9e184), [`ae68535`](https://github.com/TanStack/router/commit/ae68535929043607d4ee9438f8ae401f3a064862), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`873c830`](https://github.com/TanStack/router/commit/873c830ccb2610a864ee697250e10fcc99772ffa), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`f151ab0`](https://github.com/TanStack/router/commit/f151ab018eede64ae849b77e68f3cdf31cb95cc5), [`bc57fa3`](https://github.com/TanStack/router/commit/bc57fa3f12450cf34c731450947c7c8f1ea05e58), [`9872d2a`](https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244), [`d76a332`](https://github.com/TanStack/router/commit/d76a33284bc0668f7af4c972a6d32bd0f42b22a6), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`7e349c3`](https://github.com/TanStack/router/commit/7e349c3071ef7a346698d320fc0989998ad55734), [`9448caa`](https://github.com/TanStack/router/commit/9448caa03a89076b9770631c356c0cc502802c09), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`700a714`](https://github.com/TanStack/router/commit/700a714c5fb64199b4edfaa3273d230c9894e274), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef)]:
  - @tanstack/router-core@1.171.30
  - @tanstack/history@1.162.4
  - @tanstack/start-client-core@1.170.30
  - @tanstack/start-storage-context@1.167.32

## 1.169.34

### Patch Changes

- [#8340](https://github.com/TanStack/router/pull/8340) [`d914b08`](https://github.com/TanStack/router/commit/d914b085bb4bf29ec18a531201e377c10681b661) - Fix `setResponseHeaders` to iterate `Headers` entries, replace existing values, and preserve separate `Set-Cookie` values.

## 1.169.33

### Patch Changes

- [#8308](https://github.com/TanStack/router/pull/8308) [`9c1871c`](https://github.com/TanStack/router/commit/9c1871ccc88bc1157186b8b460941a304ec740b8) - Validate navigation and redirect destinations, keep ambiguous relative URLs on the current origin, and constrain prerender requests and output paths. Prevent redirect headers from appearing in serialized server function response bodies.

  Preserve native form HTTP redirects, route error handling and masks for document redirects, and per-navigation destinations for shared loader redirects. Avoid redundant origin parsing and reduce link styling and server-rendering work. Configured origins must already be normalized.

  Keep blocked-link inactive props consistent during React hydration, honor explicit redirect Location headers before checking route options, and refresh Vue link state when destinations become internal. Reuse the protocol-relative URL check while parsing redirect schemes once.

  Reduce React link bundle size by sharing pathname comparisons, state-prop selection, and element creation.

  Share normalized pathname comparisons in Solid and Vue links to reduce bundle size.

- Updated dependencies [[`f9836f1`](https://github.com/TanStack/router/commit/f9836f16f0e25b0a8495f5e01e3f303b1cbc8725), [`9c1871c`](https://github.com/TanStack/router/commit/9c1871ccc88bc1157186b8b460941a304ec740b8), [`9871c06`](https://github.com/TanStack/router/commit/9871c0625806001d6bf373524821a00303438a91), [`0654c0a`](https://github.com/TanStack/router/commit/0654c0a1a427db24d9af13c1d6ad1217a588c0c9)]:
  - @tanstack/router-core@1.171.29
  - @tanstack/history@1.162.3
  - @tanstack/start-client-core@1.170.29
  - @tanstack/start-storage-context@1.167.31

## 1.169.32

### Patch Changes

- Updated dependencies [[`edf0e16`](https://github.com/TanStack/router/commit/edf0e16ebfe82ec6e8f68f403a1fda8de9e28889), [`2f20c00`](https://github.com/TanStack/router/commit/2f20c00224c5ba63467551914e0c37012588c4c2), [`28a5e45`](https://github.com/TanStack/router/commit/28a5e4504e4ea5cb1480667a4bea2588a53e110f), [`08eff50`](https://github.com/TanStack/router/commit/08eff50c447a154a3373909009e9e4375cea17ce), [`216c0c4`](https://github.com/TanStack/router/commit/216c0c48036fd1a33163b70dcabfed2b893808b0), [`2f91503`](https://github.com/TanStack/router/commit/2f9150309bc472f4a75cbe98adcdb50c76b12c7a), [`f0b5eda`](https://github.com/TanStack/router/commit/f0b5eda544606686a8a8d675a686ca1366428b96), [`50eafca`](https://github.com/TanStack/router/commit/50eafcaebbbedb6fde3b2816de7a0ace8cde4832), [`0497cae`](https://github.com/TanStack/router/commit/0497caeef3ff7e1c1c6080eca38bca24e7ec320b), [`ee28348`](https://github.com/TanStack/router/commit/ee283480dfa51150a2e0b096a6eff94a89ff8b3f), [`9035abc`](https://github.com/TanStack/router/commit/9035abc41163d83409ef582f7743a3c7be57dd93), [`c18e690`](https://github.com/TanStack/router/commit/c18e69081475a7c98f9d40bd0fe6da78ccb84598)]:
  - @tanstack/router-core@1.171.28
  - @tanstack/history@1.162.2
  - @tanstack/start-client-core@1.170.28
  - @tanstack/start-storage-context@1.167.30

## 1.169.31

### Patch Changes

- Updated dependencies [[`fa65287`](https://github.com/TanStack/router/commit/fa652872812c9433ba8b9d9a285e51b535e7367c), [`cb281d7`](https://github.com/TanStack/router/commit/cb281d70c1f5fe780f9d07bc500ea3a284a4e04b)]:
  - @tanstack/router-core@1.171.27
  - @tanstack/start-client-core@1.170.27
  - @tanstack/start-storage-context@1.167.29

## 1.169.30

### Patch Changes

- Updated dependencies [[`3e016ac`](https://github.com/TanStack/router/commit/3e016ac84ffec8119f0c25cfdd1fb17e5292bd34)]:
  - @tanstack/router-core@1.171.26
  - @tanstack/start-client-core@1.170.26
  - @tanstack/start-storage-context@1.167.28

## 1.169.29

### Patch Changes

- Updated dependencies [[`5d3785d`](https://github.com/TanStack/router/commit/5d3785dcc366b66b1c261b5d01e66af778ff1175), [`63d2cc9`](https://github.com/TanStack/router/commit/63d2cc9155ff5374112f7d067d0b278bafeb8486)]:
  - @tanstack/router-core@1.171.25
  - @tanstack/start-client-core@1.170.25
  - @tanstack/start-storage-context@1.167.27

## 1.169.28

### Patch Changes

- Updated dependencies [[`4c89b15`](https://github.com/TanStack/router/commit/4c89b15dd2b46491ee5e57985559bae8e31d62c2), [`cf6ab17`](https://github.com/TanStack/router/commit/cf6ab178b39e7628bf784759f384e0f4230e6d9e), [`bdaf73a`](https://github.com/TanStack/router/commit/bdaf73a4063ee2b02e3c9cc105ad10ce82a5a0ff)]:
  - @tanstack/router-core@1.171.24
  - @tanstack/start-client-core@1.170.24
  - @tanstack/start-storage-context@1.167.26

## 1.169.27

### Patch Changes

- Updated dependencies [[`31882c7`](https://github.com/TanStack/router/commit/31882c7fa87debef236228831655cb112c20ce90)]:
  - @tanstack/router-core@1.171.23
  - @tanstack/start-client-core@1.170.23
  - @tanstack/start-storage-context@1.167.25

## 1.169.26

### Patch Changes

- Updated dependencies [[`7e93431`](https://github.com/TanStack/router/commit/7e93431ae9ff58c91c3c5ca10ffcb8414c1d0b13)]:
  - @tanstack/router-core@1.171.22
  - @tanstack/start-client-core@1.170.22
  - @tanstack/start-storage-context@1.167.24

## 1.169.25

### Patch Changes

- Updated dependencies [[`51138a8`](https://github.com/TanStack/router/commit/51138a824cea053738f125c4c95073bd6286ff05)]:
  - @tanstack/router-core@1.171.21
  - @tanstack/start-client-core@1.170.21
  - @tanstack/start-storage-context@1.167.23

## 1.169.24

### Patch Changes

- Updated dependencies [[`44a8c3e`](https://github.com/TanStack/router/commit/44a8c3e1d2af305064b2363d97fc7847c6f1a246), [`c59788c`](https://github.com/TanStack/router/commit/c59788ca20f2d2e7f264a859ebe01b7646ba3154), [`5253e70`](https://github.com/TanStack/router/commit/5253e70db2083d68a788fb7c9a043bb0c5518f2a)]:
  - @tanstack/router-core@1.171.20
  - @tanstack/start-client-core@1.170.20
  - @tanstack/start-storage-context@1.167.22

## 1.169.23

### Patch Changes

- Updated dependencies [[`2fbc99f`](https://github.com/TanStack/router/commit/2fbc99f2c262b057cb957e6ebba1ee073c655186), [`6bede65`](https://github.com/TanStack/router/commit/6bede65d7074dcd83455151b66b4574268bc782c)]:
  - @tanstack/start-client-core@1.170.19

## 1.169.22

### Patch Changes

- Updated dependencies [[`ea3a665`](https://github.com/TanStack/router/commit/ea3a665d81cbb5074c2d77ec953255ab534e7db9)]:
  - @tanstack/router-core@1.171.19
  - @tanstack/start-client-core@1.170.18
  - @tanstack/start-storage-context@1.167.21

## 1.169.21

### Patch Changes

- [#7967](https://github.com/TanStack/router/pull/7967) [`6aefb33`](https://github.com/TanStack/router/commit/6aefb3392595a07a93f89301d7b5e3558ff9190c) - Preserve path params in their raw string form while matching routes so structured values returned by `params.parse` produce stable match IDs and do not reuse stale loader data.

  `RouterCore.getMatchedRoutes()` now returns `[matchedRoutes, rawParams, foundRoute]` instead of an object.

- Updated dependencies [[`84db4a8`](https://github.com/TanStack/router/commit/84db4a842311df3f7e58073f6f12aaf371aeb5c7), [`9cac62a`](https://github.com/TanStack/router/commit/9cac62a5c7f99ef070991ea6f1fa7e42c746d46b), [`6aefb33`](https://github.com/TanStack/router/commit/6aefb3392595a07a93f89301d7b5e3558ff9190c)]:
  - @tanstack/router-core@1.171.18
  - @tanstack/start-client-core@1.170.17
  - @tanstack/history@1.162.1
  - @tanstack/start-storage-context@1.167.20

## 1.169.20

### Patch Changes

- [#7962](https://github.com/TanStack/router/pull/7962) [`b2908c6`](https://github.com/TanStack/router/commit/b2908c642ac09aa08e6d965d2a820d7186e42fd5) - Update Seroval dependencies to version 1.6.2.

- Updated dependencies [[`b2908c6`](https://github.com/TanStack/router/commit/b2908c642ac09aa08e6d965d2a820d7186e42fd5)]:
  - @tanstack/router-core@1.171.17
  - @tanstack/start-client-core@1.170.16
  - @tanstack/start-storage-context@1.167.19

## 1.169.19

### Patch Changes

- Updated dependencies [[`45c4ad8`](https://github.com/TanStack/router/commit/45c4ad8d629e291fab70c37900525449e415ffcd)]:
  - @tanstack/router-core@1.171.16
  - @tanstack/start-client-core@1.170.15
  - @tanstack/start-storage-context@1.167.18

## 1.169.18

### Patch Changes

- [#7944](https://github.com/TanStack/router/pull/7944) [`65f7b7f`](https://github.com/TanStack/router/commit/65f7b7f791272f2ea581a1fe0fcd43183bc01162) - Use focused server entrypoints for shared constants and handler helpers so build tooling and framework renderers do not traverse the full Start server barrel.

## 1.169.17

### Patch Changes

- Updated dependencies [[`e2dd204`](https://github.com/TanStack/router/commit/e2dd2049cb42eb219d3b447b8605066d19d9c1fa)]:
  - @tanstack/router-core@1.171.15
  - @tanstack/start-client-core@1.170.14
  - @tanstack/start-storage-context@1.167.17

## 1.169.16

### Patch Changes

- Updated dependencies [[`9809a06`](https://github.com/TanStack/router/commit/9809a0619d4ed3fe8c2a393af5b9eca4b6c7695b), [`ba52d2b`](https://github.com/TanStack/router/commit/ba52d2b8f9e95d6becd1be14c020b35f3231e02c)]:
  - @tanstack/router-core@1.171.14
  - @tanstack/start-client-core@1.170.13
  - @tanstack/start-storage-context@1.167.16

## 1.169.15

### Patch Changes

- [#7599](https://github.com/TanStack/router/pull/7599) [`96eca43`](https://github.com/TanStack/router/commit/96eca43ab8ee21917a8075521bef6dcf15fc7a43) - Skip a full router.update for faster createStartHandler

## 1.169.14

### Patch Changes

- Updated dependencies [[`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825)]:
  - @tanstack/start-client-core@1.170.12

## 1.169.13

### Patch Changes

- Updated dependencies [[`776d8ef`](https://github.com/TanStack/router/commit/776d8ef283e5bd9ffe97d43bc3a7f58064cd7e03)]:
  - @tanstack/router-core@1.171.13
  - @tanstack/start-client-core@1.170.11
  - @tanstack/start-storage-context@1.167.15

## 1.169.12

### Patch Changes

- Updated dependencies [[`df1076c`](https://github.com/TanStack/router/commit/df1076c03ae5a51ab384bebd4d6afda20fb6f107)]:
  - @tanstack/router-core@1.171.12
  - @tanstack/start-client-core@1.170.10
  - @tanstack/start-storage-context@1.167.14

## 1.169.11

### Patch Changes

- Updated dependencies [[`ac10815`](https://github.com/TanStack/router/commit/ac10815f387d25b15163ff711b4049e8f8482d01)]:
  - @tanstack/router-core@1.171.11
  - @tanstack/start-client-core@1.170.9
  - @tanstack/start-storage-context@1.167.13

## 1.169.10

### Patch Changes

- Updated dependencies [[`2cca73c`](https://github.com/TanStack/router/commit/2cca73c92262ffd96dac4e283c9f69fb37f4b43a), [`7a83e67`](https://github.com/TanStack/router/commit/7a83e67e6596fbef21cb0a88a7127f5935bed2ba), [`76b3d3b`](https://github.com/TanStack/router/commit/76b3d3b24522bd3d1d216674c441252c9b8f184c)]:
  - @tanstack/router-core@1.171.10
  - @tanstack/start-client-core@1.170.8
  - @tanstack/start-storage-context@1.167.12

## 1.169.9

### Patch Changes

- Updated dependencies [[`b4cd5af`](https://github.com/TanStack/router/commit/b4cd5af8d0f9d4aaa2d29095e6a261b9181bc778)]:
  - @tanstack/router-core@1.171.9
  - @tanstack/start-client-core@1.170.7
  - @tanstack/start-storage-context@1.167.11

## 1.169.8

### Patch Changes

- [#7509](https://github.com/TanStack/router/pull/7509) [`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b) - feat(rsbuild): add RSC support

## 1.169.7

### Patch Changes

- Updated dependencies [[`2f53749`](https://github.com/TanStack/router/commit/2f5374945e2138559a51464f45a5152eae67e1dd)]:
  - @tanstack/router-core@1.171.8
  - @tanstack/start-client-core@1.170.6
  - @tanstack/start-storage-context@1.167.10

## 1.169.6

### Patch Changes

- [#7497](https://github.com/TanStack/router/pull/7497) [`d1997b6`](https://github.com/TanStack/router/commit/d1997b66d7c24c1d64772bb8bab5caf9c6d9cc48) - fix streaming

- Updated dependencies [[`d1997b6`](https://github.com/TanStack/router/commit/d1997b66d7c24c1d64772bb8bab5caf9c6d9cc48)]:
  - @tanstack/router-core@1.171.7
  - @tanstack/start-client-core@1.170.5
  - @tanstack/start-storage-context@1.167.9

## 1.169.5

### Patch Changes

- [#7501](https://github.com/TanStack/router/pull/7501) [`9c09bca`](https://github.com/TanStack/router/commit/9c09bca59e9613e9a6fd9b7149b0737898e705d6) - fix(start): emit client entry scripts from the root route manifest. When `scriptFormat: 'iife'` and the entry chunk has static-import siblings (e.g. an extracted runtime via `optimization.runtimeChunk: 'single'`), the manifest now includes those async siblings before the async client entry in root route scripts, fixing hydration for IIFE bundles with extracted runtimes.

## 1.169.4

### Patch Changes

- Fix serialization adapter module resolution in TanStack Start. Vite dev now uses clean runtime-specific virtual module IDs instead of browser requests containing encoded null-byte virtual IDs, which avoids reverse proxy failures. When no serialization adapters are configured, Vite and Rsbuild now resolve `#tanstack-start-plugin-adapters` through the package empty-adapter fallback. ([#7484](https://github.com/TanStack/router/pull/7484))

- Publish matching TanStack Start dev server packages so fresh installs do not pair a Start plugin that no longer provides `tanstack-start-injected-head-scripts:v` with an older Start server runtime that still imports it. ([#7487](https://github.com/TanStack/router/pull/7487))

- Updated dependencies [[`a82cec6`](https://github.com/TanStack/router/commit/a82cec69474c366b36efdb3f43c4efe8311c485a)]:
  - @tanstack/start-client-core@1.170.4

## 1.169.3

### Patch Changes

- Add support for Rsbuild client output formats, including module output by default and IIFE output for classic script environments. ([#7477](https://github.com/TanStack/router/pull/7477))

  Client entry scripts and preloads are now represented as root route manifest assets, script preloads follow the manifest script format, and script asset cross-origin configuration uses the `script` key. The `transformAssets` script callback context now exposes only `kind: 'script'` and `url`, keeping script format handling internal to manifest rendering.

- Updated dependencies [[`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509)]:
  - @tanstack/router-core@1.171.6
  - @tanstack/start-client-core@1.170.3
  - @tanstack/start-storage-context@1.167.8

## 1.169.2

### Patch Changes

- Updated dependencies [[`5268ba4`](https://github.com/TanStack/router/commit/5268ba4566233ea58880df85f167ad0401a93a46)]:
  - @tanstack/router-core@1.171.5
  - @tanstack/start-client-core@1.170.2
  - @tanstack/start-storage-context@1.167.7

## 1.169.1

### Patch Changes

- Updated dependencies [[`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960), [`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960)]:
  - @tanstack/router-core@1.171.4
  - @tanstack/start-client-core@1.170.1
  - @tanstack/start-storage-context@1.167.6

## 1.169.0

### Minor Changes

- Add deferred Hydrate boundary support for TanStack Start. ([#7362](https://github.com/TanStack/router/pull/7362))

  Hydrate boundaries can now be code-split by the Start compiler, preload their generated client chunks, preserve server-rendered fallback HTML, and replay interaction-triggered events after hydration. The compiler integration now uses a Start-owned compiler plugin for Hydrate virtual modules across Vite and Rsbuild, with dev invalidation for generated virtual modules.

  Shared AST utilities used by the router code-splitter and Hydrate virtual modules were moved into `@tanstack/router-utils` so both pipelines can retain referenced top-level declarations, unwrap local exports, and let dead-code elimination remove unused route module code.

### Patch Changes

- Updated dependencies [[`5fa9e55`](https://github.com/TanStack/router/commit/5fa9e555f3a2edb5e45586623e6bcbfa7f7c7a6b)]:
  - @tanstack/start-client-core@1.170.0
  - @tanstack/router-core@1.171.3
  - @tanstack/start-storage-context@1.167.5

## 1.168.4

### Patch Changes

- Updated dependencies [[`b60eb36`](https://github.com/TanStack/router/commit/b60eb36e59e8a468ee0742cbcf7f47aca1ff1c67)]:
  - @tanstack/router-core@1.171.2
  - @tanstack/start-client-core@1.169.4
  - @tanstack/start-storage-context@1.167.4

## 1.168.3

### Patch Changes

- Updated dependencies [[`d9cf933`](https://github.com/TanStack/router/commit/d9cf9331b83fcbd2abfee75d839d862f9bb18e6b)]:
  - @tanstack/router-core@1.171.1
  - @tanstack/start-client-core@1.169.3
  - @tanstack/start-storage-context@1.167.3

## 1.168.2

### Patch Changes

- Updated dependencies [[`d533f87`](https://github.com/TanStack/router/commit/d533f87976704098a40b48f160b37c28c8182806)]:
  - @tanstack/router-core@1.171.0
  - @tanstack/start-client-core@1.169.2
  - @tanstack/start-storage-context@1.167.2

## 1.168.1

### Patch Changes

- Add runtime-configurable inline CSS and opt-in CSS URL templates for transformAssets. ([#7380](https://github.com/TanStack/router/pull/7380))

- Updated dependencies [[`2387a2e`](https://github.com/TanStack/router/commit/2387a2eea0683004cc400b9f71bed5944eb60110)]:
  - @tanstack/router-core@1.170.1
  - @tanstack/start-client-core@1.169.1
  - @tanstack/start-storage-context@1.167.1

## 1.168.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

### Patch Changes

- add createCsrfMiddleware based on Sec-Fetch-Site header, auto-apply to unconfigured servers, warn for others ([#7373](https://github.com/TanStack/router/pull/7373))

- Updated dependencies [[`b1c061a`](https://github.com/TanStack/router/commit/b1c061aff9185cdf5fdc08c0136382a9dce0302f), [`201e150`](https://github.com/TanStack/router/commit/201e150bd1412bae2faa9ce53f0fefcb7574ac14)]:
  - @tanstack/router-core@1.170.0
  - @tanstack/history@1.162.0
  - @tanstack/start-client-core@1.169.0
  - @tanstack/start-storage-context@1.167.0

## 1.167.30

### Patch Changes

- Update seroval dependencies to version 1.5.4. ([#7340](https://github.com/TanStack/router/pull/7340))

- Updated dependencies [[`35e88f0`](https://github.com/TanStack/router/commit/35e88f04996d71019a1868b7b06ecb4ddbc9df9e)]:
  - @tanstack/router-core@1.169.2
  - @tanstack/start-client-core@1.168.2
  - @tanstack/start-storage-context@1.166.35

## 1.167.29

### Patch Changes

- fix(start-server-core): fall back HEAD requests to GET then ANY per RFC 9110 §9.3.2 ([#7325](https://github.com/TanStack/router/pull/7325))

## 1.167.28

### Patch Changes

- Add opt-in Start response Link headers for collected Early Hints. ([#7327](https://github.com/TanStack/router/pull/7327))

## 1.167.27

### Patch Changes

- Add experimental HTTP 103 Early Hints support to Start server handlers. ([#7324](https://github.com/TanStack/router/pull/7324))

## 1.167.26

### Patch Changes

- Updated dependencies [[`4a1e63f`](https://github.com/TanStack/router/commit/4a1e63f1d1230b1ed8234609acad4639d8982c13)]:
  - @tanstack/router-core@1.169.1
  - @tanstack/start-client-core@1.168.1
  - @tanstack/start-storage-context@1.166.34

## 1.167.25

### Patch Changes

- Updated dependencies [[`82b0613`](https://github.com/TanStack/router/commit/82b06132af776f74603ab27977cc277d6219a845)]:
  - @tanstack/start-client-core@1.168.0

## 1.167.24

### Patch Changes

- Updated dependencies [[`c992495`](https://github.com/TanStack/router/commit/c992495bf4010ff4c3597bb1f3b1ba02594e857e)]:
  - @tanstack/router-core@1.169.0
  - @tanstack/start-client-core@1.167.22
  - @tanstack/start-storage-context@1.166.33

## 1.167.23

### Patch Changes

- Updated dependencies [[`b5c4183`](https://github.com/TanStack/router/commit/b5c4183ab8b44be8a75647b7f7b588ad7c146ece)]:
  - @tanstack/router-core@1.168.18
  - @tanstack/start-client-core@1.167.21
  - @tanstack/start-storage-context@1.166.32

## 1.167.22

### Patch Changes

- Updated dependencies [[`493148b`](https://github.com/TanStack/router/commit/493148bc5378b7f9de1544d87f6aaa425c12eb34)]:
  - @tanstack/router-core@1.168.17
  - @tanstack/start-client-core@1.167.20
  - @tanstack/start-storage-context@1.166.31

## 1.167.21

### Patch Changes

- Updated dependencies [[`8b97002`](https://github.com/TanStack/router/commit/8b97002af3f6d15204e60c55d3f5735b78bd7efe)]:
  - @tanstack/start-client-core@1.167.19

## 1.167.20

### Patch Changes

- Add TanStack Start inline CSS manifest support for SSR so route styles can be embedded in the HTML response and hydrated without duplicate stylesheet links. ([#7253](https://github.com/TanStack/router/pull/7253))

- Updated dependencies [[`4d864ee`](https://github.com/TanStack/router/commit/4d864eebbd184265eabb563d326ab409c93feb17)]:
  - @tanstack/router-core@1.168.16
  - @tanstack/start-client-core@1.167.18
  - @tanstack/start-storage-context@1.166.30

## 1.167.19

### Patch Changes

- Updated dependencies [[`16f6892`](https://github.com/TanStack/router/commit/16f6892d6b7ceadf606677c5a40e743f29163aa6)]:
  - @tanstack/router-core@1.168.15
  - @tanstack/start-client-core@1.167.17
  - @tanstack/start-storage-context@1.166.29

## 1.167.18

### Patch Changes

- chore: bump to h3 v2-rc.20 ([#7140](https://github.com/TanStack/router/pull/7140))

- Updated dependencies [[`0e2c900`](https://github.com/TanStack/router/commit/0e2c9003c18ae07c09969189c028f277ea562a7a)]:
  - @tanstack/router-core@1.168.14
  - @tanstack/start-client-core@1.167.16
  - @tanstack/start-storage-context@1.166.28

## 1.167.17

### Patch Changes

- Reduce React Start SSR manifest payload size by omitting unmatched route assets from dehydrated router state while keeping start-manifest asset serialization deduplicated by shared object identity. ([#7157](https://github.com/TanStack/router/pull/7157))

  This improves SSR HTML size for apps with many routes that share the same CSS assets and adds regression coverage for CSS module hydration, navigation, and start-manifest asset reuse.

- Updated dependencies [[`812792f`](https://github.com/TanStack/router/commit/812792fbda3caf97b300770855cf5641252f413b)]:
  - @tanstack/router-core@1.168.13
  - @tanstack/start-client-core@1.167.15
  - @tanstack/start-storage-context@1.166.27

## 1.167.16

### Patch Changes

- Updated dependencies [[`8ec9ca9`](https://github.com/TanStack/router/commit/8ec9ca97b472779de878c2a6510f21deb24d386c)]:
  - @tanstack/router-core@1.168.12
  - @tanstack/start-client-core@1.167.14
  - @tanstack/start-storage-context@1.166.26

## 1.167.15

### Patch Changes

- shorten internal non-minifiable store names for byte shaving ([#7152](https://github.com/TanStack/router/pull/7152))

- Updated dependencies [[`6355bb7`](https://github.com/TanStack/router/commit/6355bb75f7637ba77f06a923c18fdaf37720bb48)]:
  - @tanstack/router-core@1.168.11
  - @tanstack/start-client-core@1.167.13
  - @tanstack/start-storage-context@1.166.25

## 1.167.14

### Patch Changes

- migrate createStore > createAtom for simpler API ([#7150](https://github.com/TanStack/router/pull/7150))

- Updated dependencies [[`459057c`](https://github.com/TanStack/router/commit/459057cd2d90cff20d20e51d4964b0a8c950555e)]:
  - @tanstack/start-client-core@1.167.12
  - @tanstack/router-core@1.168.10
  - @tanstack/start-storage-context@1.166.24

## 1.167.13

### Patch Changes

- fix publishing ([`f8ac427`](https://github.com/TanStack/router/commit/f8ac427000c3fec99225926e72f9f2fc7a37231f))

- Updated dependencies [[`f8ac427`](https://github.com/TanStack/router/commit/f8ac427000c3fec99225926e72f9f2fc7a37231f)]:
  - @tanstack/start-client-core@1.167.11

## 1.167.12

### Patch Changes

- fix publishing ([`2d53c05`](https://github.com/TanStack/router/commit/2d53c056ef0b203de8a28bc92c24e8e604205d52))

## 1.167.10

### Patch Changes

- Ensure request middleware context wins over colliding client-provided context in server function execution paths, including SSR, GET, and FormData requests. ([#7135](https://github.com/TanStack/router/pull/7135))

- Updated dependencies [[`f7e9c5e`](https://github.com/TanStack/router/commit/f7e9c5e323793d1b28c96871819c265fd28ae397)]:
  - @tanstack/start-client-core@1.167.10

## 1.167.9

### Patch Changes

- Updated dependencies [[`796406d`](https://github.com/TanStack/router/commit/796406da66cfb12b518bb3ca326c9d541368fb06)]:
  - @tanstack/router-core@1.168.9
  - @tanstack/start-client-core@1.167.9
  - @tanstack/start-storage-context@1.166.23

## 1.167.8

### Patch Changes

- Updated dependencies [[`2d1ec86`](https://github.com/TanStack/router/commit/2d1ec865a446926f7db6e29dbbde82d265de6d36)]:
  - @tanstack/router-core@1.168.8
  - @tanstack/start-client-core@1.167.8
  - @tanstack/start-storage-context@1.166.22

## 1.167.7

### Patch Changes

- Updated dependencies [[`6ee0e79`](https://github.com/TanStack/router/commit/6ee0e795b085651beb2f1ac6503cdbd7eaffedd1)]:
  - @tanstack/router-core@1.168.7
  - @tanstack/start-client-core@1.167.7
  - @tanstack/start-storage-context@1.166.21

## 1.167.6

### Patch Changes

- Updated dependencies [[`42c3f3b`](https://github.com/TanStack/router/commit/42c3f3b3a3a478fd6d6894310ef94b2d23794b8e)]:
  - @tanstack/router-core@1.168.6
  - @tanstack/start-client-core@1.167.6
  - @tanstack/start-storage-context@1.166.20

## 1.167.5

### Patch Changes

- Updated dependencies [[`cf5f554`](https://github.com/TanStack/router/commit/cf5f5542476137a81515099ad740747e84512f9a)]:
  - @tanstack/router-core@1.168.5
  - @tanstack/start-client-core@1.167.5
  - @tanstack/start-storage-context@1.166.19

## 1.167.4

### Patch Changes

- Updated dependencies [[`71a8b68`](https://github.com/TanStack/router/commit/71a8b684c87c37fd4a033d99f5ba4a05c7a179f5)]:
  - @tanstack/router-core@1.168.4
  - @tanstack/start-client-core@1.167.4
  - @tanstack/start-storage-context@1.166.18

## 1.167.3

### Patch Changes

- feat: transformAssets ([#7023](https://github.com/TanStack/router/pull/7023))

- Updated dependencies [[`d81d21a`](https://github.com/TanStack/router/commit/d81d21ad05c9401bf54b24acd29401e1e4fd624c)]:
  - @tanstack/router-core@1.168.3
  - @tanstack/start-client-core@1.167.3
  - @tanstack/start-storage-context@1.166.17

## 1.167.2

### Patch Changes

- Replace tiny-invariant and tiny-warning with in-house solution for bundle-size ([#7007](https://github.com/TanStack/router/pull/7007))

- Updated dependencies [[`c9e1855`](https://github.com/TanStack/router/commit/c9e18555f3a5531e96de8f574cfca9edcdb18e5c)]:
  - @tanstack/start-client-core@1.167.2
  - @tanstack/router-core@1.168.2
  - @tanstack/start-storage-context@1.166.16

## 1.167.1

### Patch Changes

- Updated dependencies [[`91cc628`](https://github.com/TanStack/router/commit/91cc62899b75ca920fe83c5ee7f3dbb5c71a523f)]:
  - @tanstack/router-core@1.168.1
  - @tanstack/start-client-core@1.167.1
  - @tanstack/start-storage-context@1.166.15

## 1.167.0

### Minor Changes

- remove pendingMatches, cachedMatches ([#6704](https://github.com/TanStack/router/pull/6704))
  move to signal-based reactivity
  solid uses its own native signals

### Patch Changes

- Updated dependencies [[`0545239`](https://github.com/TanStack/router/commit/054523900b2ee19308e5a88417dadfc6923afe30)]:
  - @tanstack/start-client-core@1.167.0
  - @tanstack/router-core@1.168.0
  - @tanstack/start-storage-context@1.166.14

## 1.166.13

### Patch Changes

- Updated dependencies [[`5ff4f0b`](https://github.com/TanStack/router/commit/5ff4f0b8dce1fac2bb0b0bfe2684fc677a8ee505)]:
  - @tanstack/router-core@1.167.5
  - @tanstack/start-client-core@1.166.13
  - @tanstack/start-storage-context@1.166.13

## 1.166.12

### Patch Changes

- Add @tanstack/intent AI agent skills and CLI entry points for Router and Start packages ([#6866](https://github.com/TanStack/router/pull/6866))

- Updated dependencies [[`940151c`](https://github.com/TanStack/router/commit/940151cbed0c76c92a5cf196c0905b17a956ca7e)]:
  - @tanstack/router-core@1.167.4
  - @tanstack/start-client-core@1.166.12
  - @tanstack/start-storage-context@1.166.12

## 1.166.11

### Patch Changes

- Updated dependencies [[`32fcba7`](https://github.com/TanStack/router/commit/32fcba7b044b03f5901308b870f70b0b4910c220)]:
  - @tanstack/router-core@1.167.3
  - @tanstack/start-client-core@1.166.11
  - @tanstack/start-storage-context@1.166.11

## 1.166.10

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

- Updated dependencies [[`838b0eb`](https://github.com/TanStack/router/commit/838b0eb9a8bbbb987a0a6972c1446e01423bbd7b)]:
  - @tanstack/history@1.161.6
  - @tanstack/router-core@1.167.2
  - @tanstack/start-client-core@1.166.10
  - @tanstack/start-storage-context@1.166.10

## 1.166.9

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))

- Updated dependencies [[`ef9b241`](https://github.com/TanStack/router/commit/ef9b241f3cfe95cee40daa96da669f0ffd4a971a)]:
  - @tanstack/start-storage-context@1.166.9
  - @tanstack/start-client-core@1.166.9
  - @tanstack/router-core@1.167.1
  - @tanstack/history@1.161.5

## 1.166.8

### Patch Changes

- Updated dependencies [[`6f297a2`](https://github.com/TanStack/router/commit/6f297a249424c0fd1c1a56aa4fc12c8217be7b6a)]:
  - @tanstack/router-core@1.167.0
  - @tanstack/start-client-core@1.166.8
  - @tanstack/start-storage-context@1.166.8
