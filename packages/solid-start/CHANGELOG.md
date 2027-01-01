# @tanstack/solid-start

## 2.0.0-next.0

### Major Changes

- [#9507](https://github.com/TanStack/router/pull/9507) [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58) - TanStack Router and TanStack Start v2.

### Patch Changes

- [#9500](https://github.com/TanStack/router/pull/9500) [`bc968cd`](https://github.com/TanStack/router/commit/bc968cd060f5dc3239db11be523bbcb1c1078ce8) - With `ssr.nonce`, CSS that a route imports now also loads on client-side navigation when the page's Content Security Policy only allows styles with the nonce. Before, the browser blocked the file and the page showed an error. The optional `@rsbuild/core` peer is now `^2.1.2`, the first version whose Rspack has `import.meta.rspackNonce`.

- Updated dependencies [[`bc968cd`](https://github.com/TanStack/router/commit/bc968cd060f5dc3239db11be523bbcb1c1078ce8), [`0fdacb5`](https://github.com/TanStack/router/commit/0fdacb55fd4096a38e37b5b753675afa59c3ac46), [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58), [`757fd71`](https://github.com/TanStack/router/commit/757fd717dc77e467e8cf173d14bff634df88816b)]:
  - @tanstack/solid-router@2.0.0-next.0
  - @tanstack/start-plugin-core@2.0.0-next.0
  - @tanstack/solid-start-client@2.0.0-next.0
  - @tanstack/solid-start-server@2.0.0-next.0
  - @tanstack/start-client-core@2.0.0-next.0
  - @tanstack/start-server-core@2.0.0-next.0

## 1.170.3

### Patch Changes

- [#9367](https://github.com/TanStack/router/pull/9367) [`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9) - Build with `tsdown` instead of Vite. The public JavaScript and type exports stay the same.

- Updated dependencies [[`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9)]:
  - @tanstack/solid-router@1.171.1
  - @tanstack/solid-start-client@1.168.45
  - @tanstack/solid-start-server@1.167.53
  - @tanstack/start-client-core@1.170.42
  - @tanstack/start-plugin-core@1.173.3
  - @tanstack/start-server-core@1.170.1

## 1.170.2

### Patch Changes

- Updated dependencies [[`59b7e47`](https://github.com/TanStack/router/commit/59b7e473607ec03597d8cd48c5c7dc069e49f4ba), [`0040662`](https://github.com/TanStack/router/commit/00406620b20b0cbce778da6bedda6bf2421d6bb3), [`1739ee6`](https://github.com/TanStack/router/commit/1739ee61df3194adccca4d48a66b0dfcb45291ed), [`3dccbbc`](https://github.com/TanStack/router/commit/3dccbbc9df612fda7d26756f5d55ae8ac7253c37), [`8d51c04`](https://github.com/TanStack/router/commit/8d51c04e2fe750edd1ea3ea15fe3485ad44145f9), [`ede75be`](https://github.com/TanStack/router/commit/ede75be002a6fdf18a056845b77500d45d35d802), [`5fea98e`](https://github.com/TanStack/router/commit/5fea98e09e286d053f341d6d7b09ada22ea4ec83), [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5), [`ec04b1f`](https://github.com/TanStack/router/commit/ec04b1f65bb3b28ae033d6d8232ec4de90d26eb1), [`b78139e`](https://github.com/TanStack/router/commit/b78139e28f16b8cc257ef9e102b49e9007015e3e), [`037c31f`](https://github.com/TanStack/router/commit/037c31fe5bc6ac4b353dbd362c72ed03755f40a5), [`af05206`](https://github.com/TanStack/router/commit/af05206649cff91d3aaa41819c6a0884cb1b9347)]:
  - @tanstack/start-server-core@1.170.0
  - @tanstack/start-client-core@1.170.41
  - @tanstack/start-plugin-core@1.173.2
  - @tanstack/solid-router@1.171.0
  - @tanstack/solid-start-client@1.168.44
  - @tanstack/solid-start-server@1.167.52

## 1.170.1

### Patch Changes

- Updated dependencies [[`7d3d3ca`](https://github.com/TanStack/router/commit/7d3d3cac8c8d89a117a2c9eb879593e0b73c3fbe)]:
  - @tanstack/solid-router@1.170.44
  - @tanstack/solid-start-client@1.168.43
  - @tanstack/solid-start-server@1.167.51
  - @tanstack/start-client-core@1.170.40
  - @tanstack/start-plugin-core@1.173.1
  - @tanstack/start-server-core@1.169.46

## 1.170.0

### Minor Changes

- [#8965](https://github.com/TanStack/router/pull/8965) [`611b364`](https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9) - Start's Vite plugin can be used in a Vitest config. When Vitest resolves the config to run tests, the plugin compiles the code as it does in the app (`createServerFn`, `createIsomorphicFn`, `createServerOnlyFn`, `createClientOnlyFn`, the server-only route options), for the client in browser mode and in jsdom or happy-dom, and for the server in the Node environment. It does not set up the app's dev server, preview server or build.
  - A project needs no router entry and no routes. A package that only uses Start's compile-time APIs used to fail with "Could not resolve entry for router entry".
  - The route tree is generated once, when Vitest starts, and only for a project with a router entry and a routes directory. It is not regenerated while Vitest watches.
  - A test run never writes route files: a route file with an outdated route path and an empty route file are left as they are, with a warning.
  - A module that calls `createFileRoute`, `createRootRoute` or `createRootRouteWithContext` loses its `server`, `ssr` and `headers` options in client code even when the route generator does not know the module.
  - It needs Vitest 5.1.1 or later. Before, Vitest's translation of the wildcards in `resolve.noExternal` missed a package name with a dash, so in a project that installs Start from the registry, jsdom, happy-dom and Node tests ran `@tanstack/start-client-core` without the Start compiler.

  For this, `Generator` of `@tanstack/router-generator` takes `writeRouteFiles: false`, and `tanstackRouterGenerator` of `@tanstack/router-plugin/vite` takes options for the plugin that embeds it.

### Patch Changes

- Updated dependencies [[`611b364`](https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9), [`611b364`](https://github.com/TanStack/router/commit/611b364f8ddaa42da11f3506c14c5e2521810ba9)]:
  - @tanstack/start-plugin-core@1.173.0

## 1.169.7

### Patch Changes

- Updated dependencies [[`0b6d4f3`](https://github.com/TanStack/router/commit/0b6d4f3f6b42e704555d9ff0014ddbf8b44f8e09), [`c156097`](https://github.com/TanStack/router/commit/c156097786b685db61f535d2779cb2a52a6af8aa), [`f870933`](https://github.com/TanStack/router/commit/f8709334ac3056d007e65bc146d94702e052434b), [`70bbd11`](https://github.com/TanStack/router/commit/70bbd11025143665ab5a391ddb44cb3917e4d2e3), [`df6ac30`](https://github.com/TanStack/router/commit/df6ac3040695ddf2ec2d5e8b4be8f63273a658a6), [`2ebc0f3`](https://github.com/TanStack/router/commit/2ebc0f35866fed7345e567cf7d0925ba3c0bcc65), [`3cc054c`](https://github.com/TanStack/router/commit/3cc054c3741d15e8cb6591b0954b315e0a2327a3)]:
  - @tanstack/start-plugin-core@1.172.0

## 1.169.6

### Patch Changes

- Updated dependencies [[`3f22686`](https://github.com/TanStack/router/commit/3f226869e0af211ff7f1de5d7343e43462dbb101), [`559c7de`](https://github.com/TanStack/router/commit/559c7ded6e2a6eeda3f91c80d8c03f4cfeb9a206)]:
  - @tanstack/start-plugin-core@1.171.57

## 1.169.5

### Patch Changes

- [#8863](https://github.com/TanStack/router/pull/8863) [`01fab5a`](https://github.com/TanStack/router/commit/01fab5a6c8aed70d61d82c64bc344cbac66c240c) - The Rsbuild plugin keeps the app's `server.compress` setting instead of always setting it to `false`. Compression stays off by default: a compressed streamed page reaches the browser only once the stream ends. The optional `@rsbuild/core` peer is now `^2.0.5`, the first version whose compression keeps SSR response headers intact.

- Updated dependencies [[`01fab5a`](https://github.com/TanStack/router/commit/01fab5a6c8aed70d61d82c64bc344cbac66c240c), [`c5320d7`](https://github.com/TanStack/router/commit/c5320d7ca23eca82d720ac5629d2bad5cf7d9b02), [`545a8d3`](https://github.com/TanStack/router/commit/545a8d3790989ca502153c3292c6b1e8063257f4), [`da8c28c`](https://github.com/TanStack/router/commit/da8c28c498230a5730ce75b2693baeeb3ef68ac1)]:
  - @tanstack/start-plugin-core@1.171.56

## 1.169.4

### Patch Changes

- [#8670](https://github.com/TanStack/router/pull/8670) [`32a3360`](https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c) - Reference agent skills in other packages by their `intent load` identifier (`@tanstack/<package>#<skill>`) instead of relative file links that break once packages are installed.

- Updated dependencies [[`32a3360`](https://github.com/TanStack/router/commit/32a3360cba0e0f884b3215813a48c63467f5a53c), [`ed55775`](https://github.com/TanStack/router/commit/ed5577593a749b8c7193cc7b5d945fd084bfac2f), [`63a886d`](https://github.com/TanStack/router/commit/63a886da9040c4b039ea3bf5b3a841771375cddb), [`d9b07e8`](https://github.com/TanStack/router/commit/d9b07e8d3b724cdbfac0aa2fba4c1f7a3a241100)]:
  - @tanstack/solid-router@1.170.43
  - @tanstack/start-client-core@1.170.39
  - @tanstack/start-server-core@1.169.45
  - @tanstack/start-plugin-core@1.171.55
  - @tanstack/solid-start-client@1.168.42
  - @tanstack/solid-start-server@1.167.50

## 1.169.3

### Patch Changes

- Updated dependencies [[`18154b1`](https://github.com/TanStack/router/commit/18154b1c45454a70aa77e9d6d27c8a6e0733d031)]:
  - @tanstack/start-server-core@1.169.44
  - @tanstack/solid-router@1.170.42
  - @tanstack/solid-start-client@1.168.41
  - @tanstack/solid-start-server@1.167.49
  - @tanstack/start-client-core@1.170.38
  - @tanstack/start-plugin-core@1.171.54

## 1.169.2

### Patch Changes

- Updated dependencies [[`71d9694`](https://github.com/TanStack/router/commit/71d9694da6346fbece2cda4ecde92b0b12a7ee08), [`fdc10fa`](https://github.com/TanStack/router/commit/fdc10fa13fbac758615f9a3d37075088d1cc1e1f)]:
  - @tanstack/start-server-core@1.169.43
  - @tanstack/start-plugin-core@1.171.53
  - @tanstack/solid-start-server@1.167.48

## 1.169.1

### Patch Changes

- Updated dependencies [[`740b0ce`](https://github.com/TanStack/router/commit/740b0ce17737d1f7398740136acdbeabe80df7d8), [`d6ba115`](https://github.com/TanStack/router/commit/d6ba115d5751c75e20943f0062577cf17b446d82)]:
  - @tanstack/start-server-core@1.169.42
  - @tanstack/solid-start-server@1.167.47
  - @tanstack/start-plugin-core@1.171.52
  - @tanstack/start-client-core@1.170.37
  - @tanstack/solid-router@1.170.41
  - @tanstack/solid-start-client@1.168.40

## 1.169.0

### Minor Changes

- [#8696](https://github.com/TanStack/router/pull/8696) [`f243c61`](https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae) - TanStack Start is stable. To upgrade from a release candidate, follow [Migrate from the Release Candidate](https://tanstack.com/start/latest/docs/framework/react/migrate-from-release-candidate).

### Patch Changes

- [#8694](https://github.com/TanStack/router/pull/8694) [`550f478`](https://github.com/TanStack/router/commit/550f47881070c0558a87e1acce7f38fbc85b9549) - Remove the deprecated `.inputValidator()` from `createServerFn` and `createMiddleware`. Use `.validator()`, which takes the same validator.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Keep streaming a page when request middleware returns a response that reads the page body, such as a copy made through a wrapped global `Response`, a copy in Bun, or a body piped through a transform. Start now disposes a replaced page stream only when nothing reads it. `transferResponseBodyOwnership` is removed: return the derived response directly.

- [#7588](https://github.com/TanStack/router/pull/7588) [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5) - Remove the built-in `useSession` API. Applications choose a session library, such as iron-session, and save or destroy sessions explicitly before returning or redirecting. Connect a cookie adapter through `getCookie` and `setCookie`, or append serialized cookies with `appendResponseHeader('set-cookie', cookie)`. Existing session cookies require a deliberate migration or signing in again with a new cookie name.

  `createServerEntry` keeps the complete callback, including custom error handling, inside the request context and converts errors that escape it. The built-in entry still converts errors automatically. Raw `createStartHandler` handlers now rethrow the original error. For custom reporting, catch inside `createServerEntry`, then rethrow for default conversion or return `handleStartError(error)` to preserve response-helper status, headers, and cookies. Return an explicit `Response` when choosing a custom error payload.

  Response helpers now apply consistently across server routes, SSR, server functions, redirects, errors, and middleware response replacements. Helper setters override returned values; cookie helpers preserve independent cookies and replace matching cookie identities. Use `appendResponseHeader('set-cookie', cookie)` when adding a serialized cookie without replacing other cookies. Changed responses receive copied headers and reuse the body stream, so applications should inspect the response returned by Start rather than relying on mutation of the original response.

- [#8696](https://github.com/TanStack/router/pull/8696) [`f243c61`](https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae) - Require Vite 8 for Vite builds. Vite 7 is no longer supported.

- Updated dependencies [[`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`550f478`](https://github.com/TanStack/router/commit/550f47881070c0558a87e1acce7f38fbc85b9549), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`f3d7ee3`](https://github.com/TanStack/router/commit/f3d7ee3374c660e0fe82a03ac580a90ed2e2fa98), [`4104b8e`](https://github.com/TanStack/router/commit/4104b8ef11498706b5059c5a915f2ae47ffbc5ba), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`94d6d8e`](https://github.com/TanStack/router/commit/94d6d8e49694e225cb07e2a6777633d08aeeb3c5), [`f243c61`](https://github.com/TanStack/router/commit/f243c61e95dae64fe04da4499c0c4ec44f26abae), [`19524cc`](https://github.com/TanStack/router/commit/19524ccdd75870ce1db2f324518eeb3f23cc0f97)]:
  - @tanstack/start-server-core@1.169.41
  - @tanstack/start-client-core@1.170.36
  - @tanstack/start-plugin-core@1.171.51
  - @tanstack/solid-start-server@1.167.46
  - @tanstack/solid-router@1.170.40
  - @tanstack/solid-start-client@1.168.39

## 1.168.58

### Patch Changes

- Updated dependencies [[`4191640`](https://github.com/TanStack/router/commit/41916400b93fdb62189722266ed1d77ba9c26be9), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb), [`d35aab4`](https://github.com/TanStack/router/commit/d35aab425b07b46e222a507c0f0239644669757b), [`e7ab157`](https://github.com/TanStack/router/commit/e7ab1570ec3ba461cd1ef2c75d5fab2011cf1043), [`efc2042`](https://github.com/TanStack/router/commit/efc2042c2d02a9780c3e7efe81f123d066a869eb)]:
  - @tanstack/start-plugin-core@1.171.50
  - @tanstack/solid-router@1.170.39
  - @tanstack/start-server-core@1.169.40
  - @tanstack/solid-start-client@1.168.38
  - @tanstack/solid-start-server@1.167.45
  - @tanstack/start-client-core@1.170.35

## 1.168.57

### Patch Changes

- Updated dependencies [[`41ebd28`](https://github.com/TanStack/router/commit/41ebd288677beacb8eb56953f5f8c26e9d33313e), [`05223c2`](https://github.com/TanStack/router/commit/05223c2ada4d48af4b3881f10e3b6261898b2d40), [`d521abd`](https://github.com/TanStack/router/commit/d521abd71c69f1ff010bb3def4d417cb5fa058cb)]:
  - @tanstack/start-plugin-core@1.171.49
  - @tanstack/start-server-core@1.169.39
  - @tanstack/solid-router@1.170.38
  - @tanstack/solid-start-client@1.168.37
  - @tanstack/solid-start-server@1.167.44
  - @tanstack/start-client-core@1.170.34

## 1.168.56

### Patch Changes

- Updated dependencies [[`f5ffd38`](https://github.com/TanStack/router/commit/f5ffd3884ba26778a2a8ce53b379a5bded231676), [`488d046`](https://github.com/TanStack/router/commit/488d046a907d330429e2c807ef95326dad87480f), [`e81845f`](https://github.com/TanStack/router/commit/e81845ff1e4fc66d4e4a87f086be65906f7adb94), [`76a7c0b`](https://github.com/TanStack/router/commit/76a7c0bfadb42d5f7fe7b9e1748acc7333178c91)]:
  - @tanstack/solid-router@1.170.37
  - @tanstack/start-client-core@1.170.33
  - @tanstack/start-server-core@1.169.38
  - @tanstack/start-plugin-core@1.171.48
  - @tanstack/solid-start-client@1.168.36
  - @tanstack/solid-start-server@1.167.43

## 1.168.55

### Patch Changes

- Updated dependencies [[`222300b`](https://github.com/TanStack/router/commit/222300b82fe6f2a5e7e7f460ae21a2e35c6230d7)]:
  - @tanstack/start-plugin-core@1.171.47

## 1.168.54

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.36
  - @tanstack/solid-start-client@1.168.35
  - @tanstack/solid-start-server@1.167.42
  - @tanstack/start-client-core@1.170.32
  - @tanstack/start-plugin-core@1.171.46
  - @tanstack/start-server-core@1.169.37

## 1.168.53

### Patch Changes

- Updated dependencies [[`e561fa1`](https://github.com/TanStack/router/commit/e561fa1d7118e3d29267cc3b6ce1130d6581f387), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26), [`a1c8d1a`](https://github.com/TanStack/router/commit/a1c8d1aa759c227eae9601a030321ac4c53c24bd), [`cbbfbe3`](https://github.com/TanStack/router/commit/cbbfbe37ab1dbe328c343cb437c5660769cc9f26)]:
  - @tanstack/solid-router@1.170.35
  - @tanstack/start-plugin-core@1.171.45
  - @tanstack/solid-start-server@1.167.41
  - @tanstack/start-client-core@1.170.31
  - @tanstack/start-server-core@1.169.36
  - @tanstack/solid-start-client@1.168.34

## 1.168.52

### Patch Changes

- [#8397](https://github.com/TanStack/router/pull/8397) [`ab99818`](https://github.com/TanStack/router/commit/ab99818225835a1553a9f3513cd2093ff1b257be) - Support Rsbuild 2.2: preserve function-based Rspack watch exclusions and regular-expression flags when adding monorepo build-output exclusions, and leave string-valued Babel loader options intact in the Solid Start plugin.

- Updated dependencies [[`ab99818`](https://github.com/TanStack/router/commit/ab99818225835a1553a9f3513cd2093ff1b257be)]:
  - @tanstack/start-plugin-core@1.171.44

## 1.168.51

### Patch Changes

- Updated dependencies [[`9b2adaf`](https://github.com/TanStack/router/commit/9b2adaf8c3fca905f156c42f6a4fe17a787afcc8), [`9b2adaf`](https://github.com/TanStack/router/commit/9b2adaf8c3fca905f156c42f6a4fe17a787afcc8), [`634da91`](https://github.com/TanStack/router/commit/634da9176e16fa8aa49af459bbb054fcae7d85ef), [`e9396c9`](https://github.com/TanStack/router/commit/e9396c928945d1dd6fd3f3bd8052143794f688b5), [`9872d2a`](https://github.com/TanStack/router/commit/9872d2ac39fc05f4ef6566c0b421f71ceb115244), [`9b2adaf`](https://github.com/TanStack/router/commit/9b2adaf8c3fca905f156c42f6a4fe17a787afcc8)]:
  - @tanstack/solid-router@1.170.34
  - @tanstack/start-server-core@1.169.35
  - @tanstack/solid-start-client@1.168.33
  - @tanstack/solid-start-server@1.167.40
  - @tanstack/start-client-core@1.170.30
  - @tanstack/start-plugin-core@1.171.43

## 1.168.50

### Patch Changes

- Updated dependencies [[`b1c9219`](https://github.com/TanStack/router/commit/b1c92194397e57cecfab72de70e2dd8064a4f6d5), [`76239a3`](https://github.com/TanStack/router/commit/76239a34b732ca19d1b16d42efb83824b1de1c69), [`d914b08`](https://github.com/TanStack/router/commit/d914b085bb4bf29ec18a531201e377c10681b661)]:
  - @tanstack/solid-router@1.170.33
  - @tanstack/solid-start-client@1.168.32
  - @tanstack/start-server-core@1.169.34
  - @tanstack/solid-start-server@1.167.39
  - @tanstack/start-plugin-core@1.171.42

## 1.168.49

### Patch Changes

- Updated dependencies [[`49bcd4d`](https://github.com/TanStack/router/commit/49bcd4db743dba4a783d5533a42a0f97a5721292), [`9c1871c`](https://github.com/TanStack/router/commit/9c1871ccc88bc1157186b8b460941a304ec740b8), [`919c397`](https://github.com/TanStack/router/commit/919c3971493374cccc963e75b9b2a4e98ebf878a)]:
  - @tanstack/start-plugin-core@1.171.41
  - @tanstack/solid-router@1.170.32
  - @tanstack/start-server-core@1.169.33
  - @tanstack/solid-start-client@1.168.31
  - @tanstack/solid-start-server@1.167.38
  - @tanstack/start-client-core@1.170.29

## 1.168.48

### Patch Changes

- Updated dependencies [[`2f20c00`](https://github.com/TanStack/router/commit/2f20c00224c5ba63467551914e0c37012588c4c2), [`28a5e45`](https://github.com/TanStack/router/commit/28a5e4504e4ea5cb1480667a4bea2588a53e110f), [`f0b5eda`](https://github.com/TanStack/router/commit/f0b5eda544606686a8a8d675a686ca1366428b96), [`37877da`](https://github.com/TanStack/router/commit/37877da166fe4ce055c7b85e138b6681ebd7e8b4), [`0497cae`](https://github.com/TanStack/router/commit/0497caeef3ff7e1c1c6080eca38bca24e7ec320b), [`0caf6b9`](https://github.com/TanStack/router/commit/0caf6b9a2b7e14b0b146c74cc27cb05c19d700a5)]:
  - @tanstack/solid-router@1.170.31
  - @tanstack/start-plugin-core@1.171.40
  - @tanstack/solid-start-client@1.168.30
  - @tanstack/solid-start-server@1.167.37
  - @tanstack/start-client-core@1.170.28
  - @tanstack/start-server-core@1.169.32

## 1.168.47

### Patch Changes

- Updated dependencies [[`fa65287`](https://github.com/TanStack/router/commit/fa652872812c9433ba8b9d9a285e51b535e7367c), [`cb281d7`](https://github.com/TanStack/router/commit/cb281d70c1f5fe780f9d07bc500ea3a284a4e04b), [`a0041bb`](https://github.com/TanStack/router/commit/a0041bb36e700b3263b894e4d1573d924383b56b)]:
  - @tanstack/solid-router@1.170.30
  - @tanstack/start-plugin-core@1.171.39
  - @tanstack/solid-start-client@1.168.29
  - @tanstack/solid-start-server@1.167.36
  - @tanstack/start-client-core@1.170.27
  - @tanstack/start-server-core@1.169.31

## 1.168.46

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.29
  - @tanstack/solid-start-client@1.168.28
  - @tanstack/solid-start-server@1.167.35
  - @tanstack/start-client-core@1.170.26
  - @tanstack/start-plugin-core@1.171.38
  - @tanstack/start-server-core@1.169.30

## 1.168.45

### Patch Changes

- Updated dependencies [[`5d3785d`](https://github.com/TanStack/router/commit/5d3785dcc366b66b1c261b5d01e66af778ff1175)]:
  - @tanstack/solid-router@1.170.28
  - @tanstack/solid-start-client@1.168.27
  - @tanstack/solid-start-server@1.167.34
  - @tanstack/start-client-core@1.170.25
  - @tanstack/start-plugin-core@1.171.37
  - @tanstack/start-server-core@1.169.29

## 1.168.44

### Patch Changes

- Updated dependencies [[`0fdf9ff`](https://github.com/TanStack/router/commit/0fdf9ff16fc532de9fc131d18df167ebd8038720)]:
  - @tanstack/solid-router@1.170.27
  - @tanstack/solid-start-client@1.168.26
  - @tanstack/solid-start-server@1.167.33
  - @tanstack/start-client-core@1.170.24
  - @tanstack/start-plugin-core@1.171.36
  - @tanstack/start-server-core@1.169.28

## 1.168.43

### Patch Changes

- Updated dependencies [[`31882c7`](https://github.com/TanStack/router/commit/31882c7fa87debef236228831655cb112c20ce90), [`3848503`](https://github.com/TanStack/router/commit/38485038c52ff898777cabeeeb2eaaa29c93f789)]:
  - @tanstack/solid-router@1.170.26
  - @tanstack/solid-start-client@1.168.25
  - @tanstack/solid-start-server@1.167.32
  - @tanstack/start-client-core@1.170.23
  - @tanstack/start-plugin-core@1.171.35
  - @tanstack/start-server-core@1.169.27

## 1.168.42

### Patch Changes

- Updated dependencies [[`f500760`](https://github.com/TanStack/router/commit/f5007607d62e932b8df19de866cdc6bddcff8db3), [`1aafca9`](https://github.com/TanStack/router/commit/1aafca9b45d24f8f0dba78e716fc9582346c6ca1), [`aa10b65`](https://github.com/TanStack/router/commit/aa10b6589eeda215f5a60ea0af95a3101d8c414e)]:
  - @tanstack/solid-router@1.170.25
  - @tanstack/solid-start-client@1.168.24
  - @tanstack/solid-start-server@1.167.31
  - @tanstack/start-client-core@1.170.22
  - @tanstack/start-plugin-core@1.171.34
  - @tanstack/start-server-core@1.169.26

## 1.168.41

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.24
  - @tanstack/solid-start-client@1.168.23
  - @tanstack/solid-start-server@1.167.30
  - @tanstack/start-client-core@1.170.21
  - @tanstack/start-plugin-core@1.171.33
  - @tanstack/start-server-core@1.169.25

## 1.168.40

### Patch Changes

- Updated dependencies [[`c59788c`](https://github.com/TanStack/router/commit/c59788ca20f2d2e7f264a859ebe01b7646ba3154)]:
  - @tanstack/start-client-core@1.170.20
  - @tanstack/solid-router@1.170.23
  - @tanstack/solid-start-client@1.168.22
  - @tanstack/solid-start-server@1.167.29
  - @tanstack/start-plugin-core@1.171.32
  - @tanstack/start-server-core@1.169.24

## 1.168.39

### Patch Changes

- Updated dependencies [[`2fbc99f`](https://github.com/TanStack/router/commit/2fbc99f2c262b057cb957e6ebba1ee073c655186), [`6bede65`](https://github.com/TanStack/router/commit/6bede65d7074dcd83455151b66b4574268bc782c)]:
  - @tanstack/start-client-core@1.170.19
  - @tanstack/solid-start-client@1.168.21
  - @tanstack/start-server-core@1.169.23
  - @tanstack/solid-start-server@1.167.28
  - @tanstack/start-plugin-core@1.171.31

## 1.168.38

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.22
  - @tanstack/solid-start-client@1.168.20
  - @tanstack/solid-start-server@1.167.27
  - @tanstack/start-client-core@1.170.18
  - @tanstack/start-plugin-core@1.171.30
  - @tanstack/start-server-core@1.169.22

## 1.168.37

### Patch Changes

- Updated dependencies [[`2435885`](https://github.com/TanStack/router/commit/2435885fa8b5e31c8c4b74d93920919f27316ebf), [`9cac62a`](https://github.com/TanStack/router/commit/9cac62a5c7f99ef070991ea6f1fa7e42c746d46b), [`86bf510`](https://github.com/TanStack/router/commit/86bf510c2923afb76804223bd04afc2a809b33e7), [`6aefb33`](https://github.com/TanStack/router/commit/6aefb3392595a07a93f89301d7b5e3558ff9190c)]:
  - @tanstack/solid-router@1.170.21
  - @tanstack/start-client-core@1.170.17
  - @tanstack/start-server-core@1.169.21
  - @tanstack/solid-start-client@1.168.19
  - @tanstack/solid-start-server@1.167.26
  - @tanstack/start-plugin-core@1.171.29

## 1.168.36

### Patch Changes

- Updated dependencies [[`b2908c6`](https://github.com/TanStack/router/commit/b2908c642ac09aa08e6d965d2a820d7186e42fd5)]:
  - @tanstack/start-client-core@1.170.16
  - @tanstack/start-plugin-core@1.171.28
  - @tanstack/start-server-core@1.169.20
  - @tanstack/solid-router@1.170.20
  - @tanstack/solid-start-client@1.168.18
  - @tanstack/solid-start-server@1.167.25

## 1.168.35

### Patch Changes

- Updated dependencies [[`45c4ad8`](https://github.com/TanStack/router/commit/45c4ad8d629e291fab70c37900525449e415ffcd)]:
  - @tanstack/solid-router@1.170.19
  - @tanstack/solid-start-client@1.168.17
  - @tanstack/solid-start-server@1.167.24
  - @tanstack/start-client-core@1.170.15
  - @tanstack/start-plugin-core@1.171.27
  - @tanstack/start-server-core@1.169.19

## 1.168.34

### Patch Changes

- Updated dependencies [[`65f7b7f`](https://github.com/TanStack/router/commit/65f7b7f791272f2ea581a1fe0fcd43183bc01162)]:
  - @tanstack/start-server-core@1.169.18
  - @tanstack/start-plugin-core@1.171.26
  - @tanstack/solid-start-server@1.167.23

## 1.168.33

### Patch Changes

- Updated dependencies [[`7592555`](https://github.com/TanStack/router/commit/7592555b86c968efbc8c817ac0cf6fdae60aabe0)]:
  - @tanstack/start-plugin-core@1.171.25

## 1.168.32

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.24

## 1.168.31

### Patch Changes

- Updated dependencies [[`ffdd64e`](https://github.com/TanStack/router/commit/ffdd64e842acacbc9d368a4803a9e474e9f0c0ff)]:
  - @tanstack/start-plugin-core@1.171.23

## 1.168.30

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.22

## 1.168.29

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.21

## 1.168.28

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.18
  - @tanstack/solid-start-client@1.168.16
  - @tanstack/solid-start-server@1.167.22
  - @tanstack/start-client-core@1.170.14
  - @tanstack/start-plugin-core@1.171.20
  - @tanstack/start-server-core@1.169.17

## 1.168.27

### Patch Changes

- Updated dependencies [[`ba52d2b`](https://github.com/TanStack/router/commit/ba52d2b8f9e95d6becd1be14c020b35f3231e02c)]:
  - @tanstack/start-client-core@1.170.13
  - @tanstack/solid-router@1.170.17
  - @tanstack/solid-start-client@1.168.15
  - @tanstack/solid-start-server@1.167.21
  - @tanstack/start-plugin-core@1.171.19
  - @tanstack/start-server-core@1.169.16

## 1.168.26

### Patch Changes

- Updated dependencies [[`96eca43`](https://github.com/TanStack/router/commit/96eca43ab8ee21917a8075521bef6dcf15fc7a43), [`41e7a24`](https://github.com/TanStack/router/commit/41e7a24f693b0f58c2bef89a2b8c4d084acbd531), [`e499164`](https://github.com/TanStack/router/commit/e499164c722841271af4aa2215483476bdb94c94)]:
  - @tanstack/start-server-core@1.169.15
  - @tanstack/solid-router@1.170.16
  - @tanstack/start-plugin-core@1.171.18
  - @tanstack/solid-start-server@1.167.20
  - @tanstack/solid-start-client@1.168.14

## 1.168.25

### Patch Changes

- [#7566](https://github.com/TanStack/router/pull/7566) [`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825) - Add `validator()` as the canonical server function and middleware validator method. Deprecate `inputValidator()` and emit compiler warnings for remaining uses.

- Updated dependencies [[`9bebf8d`](https://github.com/TanStack/router/commit/9bebf8dc9f2bf74b680c065a5aa63d03b9622825)]:
  - @tanstack/start-client-core@1.170.12
  - @tanstack/start-plugin-core@1.171.17
  - @tanstack/solid-start-client@1.168.13
  - @tanstack/start-server-core@1.169.14
  - @tanstack/solid-start-server@1.167.19

## 1.168.24

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.15
  - @tanstack/solid-start-client@1.168.12
  - @tanstack/solid-start-server@1.167.18
  - @tanstack/start-client-core@1.170.11
  - @tanstack/start-plugin-core@1.171.16
  - @tanstack/start-server-core@1.169.13

## 1.168.23

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.14
  - @tanstack/solid-start-client@1.168.11
  - @tanstack/solid-start-server@1.167.17
  - @tanstack/start-client-core@1.170.10
  - @tanstack/start-plugin-core@1.171.15
  - @tanstack/start-server-core@1.169.12

## 1.168.22

### Patch Changes

- Updated dependencies [[`ac10815`](https://github.com/TanStack/router/commit/ac10815f387d25b15163ff711b4049e8f8482d01)]:
  - @tanstack/solid-router@1.170.13
  - @tanstack/solid-start-client@1.168.10
  - @tanstack/solid-start-server@1.167.16
  - @tanstack/start-client-core@1.170.9
  - @tanstack/start-plugin-core@1.171.14
  - @tanstack/start-server-core@1.169.11

## 1.168.21

### Patch Changes

- Updated dependencies [[`301f6ba`](https://github.com/TanStack/router/commit/301f6ba4599386edd6fb3b8423938c48eedb501f)]:
  - @tanstack/start-plugin-core@1.171.13
  - @tanstack/solid-router@1.170.12
  - @tanstack/solid-start-client@1.168.9
  - @tanstack/solid-start-server@1.167.15
  - @tanstack/start-client-core@1.170.8
  - @tanstack/start-server-core@1.169.10

## 1.168.20

### Patch Changes

- Updated dependencies [[`8091918`](https://github.com/TanStack/router/commit/80919186cbdd0deb948b46fe328881a14a08f414)]:
  - @tanstack/start-plugin-core@1.171.12

## 1.168.19

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.11
  - @tanstack/solid-start-client@1.168.8
  - @tanstack/solid-start-server@1.167.14
  - @tanstack/start-client-core@1.170.7
  - @tanstack/start-plugin-core@1.171.11
  - @tanstack/start-server-core@1.169.9

## 1.168.18

### Patch Changes

- [#7509](https://github.com/TanStack/router/pull/7509) [`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b) - feat(rsbuild): add RSC support

- Updated dependencies [[`9cb7a00`](https://github.com/TanStack/router/commit/9cb7a003e6e5fa3706711870c7b10a5266356e3b)]:
  - @tanstack/start-plugin-core@1.171.10
  - @tanstack/start-server-core@1.169.8
  - @tanstack/solid-start-server@1.167.13

## 1.168.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.10
  - @tanstack/solid-start-client@1.168.7
  - @tanstack/solid-start-server@1.167.12
  - @tanstack/start-client-core@1.170.6
  - @tanstack/start-plugin-core@1.171.9
  - @tanstack/start-server-core@1.169.7

## 1.168.16

### Patch Changes

- Updated dependencies [[`d1997b6`](https://github.com/TanStack/router/commit/d1997b66d7c24c1d64772bb8bab5caf9c6d9cc48)]:
  - @tanstack/start-server-core@1.169.6
  - @tanstack/solid-router@1.170.9
  - @tanstack/solid-start-server@1.167.11
  - @tanstack/start-plugin-core@1.171.8
  - @tanstack/solid-start-client@1.168.6
  - @tanstack/start-client-core@1.170.5

## 1.168.15

### Patch Changes

- Updated dependencies [[`9c09bca`](https://github.com/TanStack/router/commit/9c09bca59e9613e9a6fd9b7149b0737898e705d6)]:
  - @tanstack/start-plugin-core@1.171.7
  - @tanstack/start-server-core@1.169.5
  - @tanstack/solid-start-server@1.167.10

## 1.168.14

### Patch Changes

- [#7492](https://github.com/TanStack/router/pull/7492) [`71fb329`](https://github.com/TanStack/router/commit/71fb3297e93a126e1bcfd9eeb0626cc4b8df8dd8) - Avoid pulling the client hydration entry into root `@tanstack/react-start` and `@tanstack/solid-start` imports by re-exporting `Hydrate` from framework client Hydrate-only subpaths.

- Updated dependencies [[`71fb329`](https://github.com/TanStack/router/commit/71fb3297e93a126e1bcfd9eeb0626cc4b8df8dd8)]:
  - @tanstack/solid-start-client@1.168.5

## 1.168.13

### Patch Changes

- Fix serialization adapter module resolution in TanStack Start. Vite dev now uses clean runtime-specific virtual module IDs instead of browser requests containing encoded null-byte virtual IDs, which avoids reverse proxy failures. When no serialization adapters are configured, Vite and Rsbuild now resolve `#tanstack-start-plugin-adapters` through the package empty-adapter fallback. ([#7484](https://github.com/TanStack/router/pull/7484))

- Publish matching TanStack Start dev server packages so fresh installs do not pair a Start plugin that no longer provides `tanstack-start-injected-head-scripts:v` with an older Start server runtime that still imports it. ([#7487](https://github.com/TanStack/router/pull/7487))

- Updated dependencies [[`a82cec6`](https://github.com/TanStack/router/commit/a82cec69474c366b36efdb3f43c4efe8311c485a), [`d8be4f8`](https://github.com/TanStack/router/commit/d8be4f8adf912128c96b7f83e9a6c49fb24b5eed)]:
  - @tanstack/start-plugin-core@1.171.6
  - @tanstack/start-client-core@1.170.4
  - @tanstack/start-server-core@1.169.4
  - @tanstack/solid-start-client@1.168.4
  - @tanstack/solid-start-server@1.167.9

## 1.168.12

### Patch Changes

- Add Vite bundled dev mode support for TanStack Start. Start now recognizes Vite's `experimental.bundledDev` opt-in, uses the bundled dev client entry in the dev manifest, keeps server requests pointed at the latest client build output, and preserves import-protection behavior for bundled client dev. ([#7482](https://github.com/TanStack/router/pull/7482))

- Updated dependencies [[`90adda9`](https://github.com/TanStack/router/commit/90adda91aab7212cbcdb6159176b39d9ed01b827)]:
  - @tanstack/start-plugin-core@1.171.5

## 1.168.11

### Patch Changes

- Add support for Rsbuild client output formats, including module output by default and IIFE output for classic script environments. ([#7477](https://github.com/TanStack/router/pull/7477))

  Client entry scripts and preloads are now represented as root route manifest assets, script preloads follow the manifest script format, and script asset cross-origin configuration uses the `script` key. The `transformAssets` script callback context now exposes only `kind: 'script'` and `url`, keeping script format handling internal to manifest rendering.

- Fix Rsbuild server function metadata replay when Rspack restores modules from its persistent cache. ([#7477](https://github.com/TanStack/router/pull/7477))

  Server function metadata is now stored on Rspack module build info and replayed from cached modules before resolver modules are rebuilt, preventing warm restarts from losing server function registrations.

- Updated dependencies [[`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509), [`51a97a1`](https://github.com/TanStack/router/commit/51a97a167fb3ef1b8ca70fbb63db635158f43509)]:
  - @tanstack/solid-router@1.170.8
  - @tanstack/start-plugin-core@1.171.4
  - @tanstack/start-server-core@1.169.3
  - @tanstack/solid-start-client@1.168.3
  - @tanstack/solid-start-server@1.167.8
  - @tanstack/start-client-core@1.170.3

## 1.168.10

### Patch Changes

- Explicitly re-export public API names from `@tanstack/start-client-core` (`createServerFn`, `createMiddleware`, `createStart`, `createCsrfMiddleware`, `createIsomorphicFn`, `createClientOnlyFn`, `createServerOnlyFn`) alongside the existing `export *`. The explicit named re-exports are registered at link time (via Vite SSR's `defineExport` at `fileStartIndex`), so the namespace has these getters before any import body runs — survives the cold-start SSR cycle through user middleware where `export *` would otherwise produce a partial facade (`createMiddleware is not a function`). Workaround for vitejs/vite#22491 / #22493. ([#7466](https://github.com/TanStack/router/pull/7466))

- Updated dependencies []:
  - @tanstack/solid-router@1.170.7
  - @tanstack/solid-start-client@1.168.2
  - @tanstack/solid-start-server@1.167.7
  - @tanstack/start-client-core@1.170.2
  - @tanstack/start-plugin-core@1.171.3
  - @tanstack/start-server-core@1.169.2

## 1.168.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.171.2

## 1.168.8

### Patch Changes

- Updated dependencies [[`0300f87`](https://github.com/TanStack/router/commit/0300f87ec5a7f878ffbe0b181acf84cba9139960)]:
  - @tanstack/solid-router@1.170.6
  - @tanstack/solid-start-client@1.168.1
  - @tanstack/solid-start-server@1.167.6
  - @tanstack/start-client-core@1.170.1
  - @tanstack/start-plugin-core@1.171.1
  - @tanstack/start-server-core@1.169.1

## 1.168.7

### Patch Changes

- Updated dependencies [[`5fa9e55`](https://github.com/TanStack/router/commit/5fa9e555f3a2edb5e45586623e6bcbfa7f7c7a6b)]:
  - @tanstack/solid-start-client@1.168.0
  - @tanstack/start-client-core@1.170.0
  - @tanstack/start-plugin-core@1.171.0
  - @tanstack/start-server-core@1.169.0
  - @tanstack/solid-start-server@1.167.5
  - @tanstack/solid-router@1.170.5

## 1.168.6

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.4
  - @tanstack/solid-start-client@1.167.4
  - @tanstack/solid-start-server@1.167.4
  - @tanstack/start-client-core@1.169.4
  - @tanstack/start-plugin-core@1.170.6
  - @tanstack/start-server-core@1.168.4

## 1.168.5

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.5

## 1.168.4

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.3
  - @tanstack/solid-start-client@1.167.3
  - @tanstack/solid-start-server@1.167.3
  - @tanstack/start-client-core@1.169.3
  - @tanstack/start-plugin-core@1.170.4
  - @tanstack/start-server-core@1.168.3

## 1.168.3

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.170.2
  - @tanstack/solid-start-client@1.167.2
  - @tanstack/solid-start-server@1.167.2
  - @tanstack/start-client-core@1.169.2
  - @tanstack/start-plugin-core@1.170.3
  - @tanstack/start-server-core@1.168.2

## 1.168.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.170.2

## 1.168.1

### Patch Changes

- Updated dependencies [[`2387a2e`](https://github.com/TanStack/router/commit/2387a2eea0683004cc400b9f71bed5944eb60110)]:
  - @tanstack/start-plugin-core@1.170.1
  - @tanstack/start-server-core@1.168.1
  - @tanstack/solid-router@1.170.1
  - @tanstack/solid-start-client@1.167.1
  - @tanstack/solid-start-server@1.167.1
  - @tanstack/start-client-core@1.169.1

## 1.168.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

### Patch Changes

- Updated dependencies [[`201e150`](https://github.com/TanStack/router/commit/201e150bd1412bae2faa9ce53f0fefcb7574ac14), [`5ae2ae5`](https://github.com/TanStack/router/commit/5ae2ae5e0f8ce32e02667a482ea9be52a6150240)]:
  - @tanstack/solid-router@1.170.0
  - @tanstack/solid-start-client@1.167.0
  - @tanstack/solid-start-server@1.167.0
  - @tanstack/start-client-core@1.169.0
  - @tanstack/start-plugin-core@1.170.0
  - @tanstack/start-server-core@1.168.0

## 1.167.62

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.20

## 1.167.61

### Patch Changes

- Updated dependencies [[`35e88f0`](https://github.com/TanStack/router/commit/35e88f04996d71019a1868b7b06ecb4ddbc9df9e)]:
  - @tanstack/start-client-core@1.168.2
  - @tanstack/start-plugin-core@1.169.19
  - @tanstack/start-server-core@1.167.30
  - @tanstack/solid-router@1.169.2
  - @tanstack/solid-start-client@1.166.47
  - @tanstack/solid-start-server@1.166.51

## 1.167.60

### Patch Changes

- Updated dependencies [[`056337e`](https://github.com/TanStack/router/commit/056337ef02ccbeaf45ec8533a227761be869e8f3)]:
  - @tanstack/start-plugin-core@1.169.18

## 1.167.59

### Patch Changes

- Updated dependencies [[`afa40ef`](https://github.com/TanStack/router/commit/afa40ef46c273c53646ba33f607fc618a07ffede)]:
  - @tanstack/start-server-core@1.167.29
  - @tanstack/solid-start-server@1.166.50
  - @tanstack/start-plugin-core@1.169.17

## 1.167.58

### Patch Changes

- Updated dependencies [[`709627f`](https://github.com/TanStack/router/commit/709627f3dbc6d97daa547a1401ef42a53bc4be32)]:
  - @tanstack/start-server-core@1.167.28
  - @tanstack/solid-start-server@1.166.49
  - @tanstack/start-plugin-core@1.169.16

## 1.167.57

### Patch Changes

- Add experimental HTTP 103 Early Hints support to Start server handlers. ([#7324](https://github.com/TanStack/router/pull/7324))

- Updated dependencies [[`238ea4a`](https://github.com/TanStack/router/commit/238ea4a4998ab3a7fd528b317e1935766ac65df8)]:
  - @tanstack/start-server-core@1.167.27
  - @tanstack/solid-start-server@1.166.48
  - @tanstack/start-plugin-core@1.169.15

## 1.167.56

### Patch Changes

- Updated dependencies [[`96818b8`](https://github.com/TanStack/router/commit/96818b8ba5ead6f1f027094841330182aff415b2)]:
  - @tanstack/start-plugin-core@1.169.14

## 1.167.55

### Patch Changes

- Updated dependencies [[`ae453b7`](https://github.com/TanStack/router/commit/ae453b78624cac1b574f0d1efbfbf6ca03922c6c)]:
  - @tanstack/start-plugin-core@1.169.13

## 1.167.54

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.169.1
  - @tanstack/solid-start-client@1.166.46
  - @tanstack/solid-start-server@1.166.47
  - @tanstack/start-client-core@1.168.1
  - @tanstack/start-plugin-core@1.169.12
  - @tanstack/start-server-core@1.167.26

## 1.167.53

### Patch Changes

- Updated dependencies [[`82b0613`](https://github.com/TanStack/router/commit/82b06132af776f74603ab27977cc277d6219a845)]:
  - @tanstack/start-client-core@1.168.0
  - @tanstack/solid-start-client@1.166.45
  - @tanstack/solid-start-server@1.166.46
  - @tanstack/start-plugin-core@1.169.11
  - @tanstack/start-server-core@1.167.25

## 1.167.52

### Patch Changes

- Updated dependencies [[`c4256c2`](https://github.com/TanStack/router/commit/c4256c2c857f392d2031cf87821e4c36a92d0382)]:
  - @tanstack/start-plugin-core@1.169.10

## 1.167.51

### Patch Changes

- Updated dependencies [[`761fcc0`](https://github.com/TanStack/router/commit/761fcc0c96dd96721b533a1fd9e2c972f222ef94)]:
  - @tanstack/start-plugin-core@1.169.9

## 1.167.50

### Patch Changes

- Updated dependencies [[`c992495`](https://github.com/TanStack/router/commit/c992495bf4010ff4c3597bb1f3b1ba02594e857e)]:
  - @tanstack/solid-router@1.169.0
  - @tanstack/solid-start-client@1.166.44
  - @tanstack/solid-start-server@1.166.45
  - @tanstack/start-client-core@1.167.22
  - @tanstack/start-plugin-core@1.169.8
  - @tanstack/start-server-core@1.167.24

## 1.167.49

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.26
  - @tanstack/solid-start-client@1.166.43
  - @tanstack/solid-start-server@1.166.44
  - @tanstack/start-client-core@1.167.21
  - @tanstack/start-plugin-core@1.169.7
  - @tanstack/start-server-core@1.167.23

## 1.167.48

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.25
  - @tanstack/solid-start-client@1.166.42
  - @tanstack/solid-start-server@1.166.43
  - @tanstack/start-client-core@1.167.20
  - @tanstack/start-plugin-core@1.169.6
  - @tanstack/start-server-core@1.167.22

## 1.167.47

### Patch Changes

- Updated dependencies [[`944b155`](https://github.com/TanStack/router/commit/944b1558965bf038eaf3c0dfb9e1ac3800d6fd3a)]:
  - @tanstack/solid-router@1.168.24
  - @tanstack/solid-start-client@1.166.41
  - @tanstack/solid-start-server@1.166.42

## 1.167.46

### Patch Changes

- Don't externalize `@tanstack/solid-query` during SSR to avoid duplicate `QueryClientContext` instances ([#7267](https://github.com/TanStack/router/pull/7267))

## 1.167.45

### Patch Changes

- Updated dependencies [[`41e37f8`](https://github.com/TanStack/router/commit/41e37f8a9c3d2a6e00e4ca6faabb6a596bc36a98), [`e054474`](https://github.com/TanStack/router/commit/e054474cd1df6f93cd69dd5d255013840441438e)]:
  - @tanstack/solid-router@1.168.23
  - @tanstack/solid-start-client@1.166.40
  - @tanstack/solid-start-server@1.166.41

## 1.167.44

### Patch Changes

- Updated dependencies [[`b732c8a`](https://github.com/TanStack/router/commit/b732c8ac26bd3b316e95b026ca2fc7c2c78a1ddd), [`d20c878`](https://github.com/TanStack/router/commit/d20c87813559ff00d0b4810c4b600d47b47eff2f)]:
  - @tanstack/solid-router@1.168.22
  - @tanstack/start-plugin-core@1.169.5
  - @tanstack/solid-start-client@1.166.39
  - @tanstack/solid-start-server@1.166.40

## 1.167.43

### Patch Changes

- Updated dependencies [[`8b97002`](https://github.com/TanStack/router/commit/8b97002af3f6d15204e60c55d3f5735b78bd7efe)]:
  - @tanstack/start-client-core@1.167.19
  - @tanstack/solid-start-client@1.166.38
  - @tanstack/solid-start-server@1.166.39
  - @tanstack/start-plugin-core@1.169.4
  - @tanstack/start-server-core@1.167.21

## 1.167.42

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.169.3

## 1.167.41

### Patch Changes

- Updated dependencies [[`4d864ee`](https://github.com/TanStack/router/commit/4d864eebbd184265eabb563d326ab409c93feb17)]:
  - @tanstack/solid-router@1.168.21
  - @tanstack/start-plugin-core@1.169.2
  - @tanstack/start-server-core@1.167.20
  - @tanstack/solid-start-client@1.166.37
  - @tanstack/solid-start-server@1.166.38
  - @tanstack/start-client-core@1.167.18

## 1.167.40

### Patch Changes

- Updated dependencies [[`9252206`](https://github.com/TanStack/router/commit/9252206e5aeafe53e31eb7baa491d07a597c4dc6)]:
  - @tanstack/start-plugin-core@1.169.1

## 1.167.39

### Patch Changes

- Split Start plugin core bundler APIs into explicit Vite and Rsbuild subpaths so projects only need the bundler they use. Mark both `vite` and `@rsbuild/core` peers as optional where Start exposes both integrations. ([#7249](https://github.com/TanStack/router/pull/7249))

- Updated dependencies [[`dda463c`](https://github.com/TanStack/router/commit/dda463c8b571519165d3adbc337db7a0b8be1072)]:
  - @tanstack/start-plugin-core@1.169.0

## 1.167.38

### Patch Changes

- rsbuild ([#7228](https://github.com/TanStack/router/pull/7228))

- Updated dependencies [[`91a7089`](https://github.com/TanStack/router/commit/91a708989d00537a21911e74ff60bbfec8266295)]:
  - @tanstack/start-plugin-core@1.168.0

## 1.167.37

### Patch Changes

- Updated dependencies [[`22dc152`](https://github.com/TanStack/router/commit/22dc15203379da15e6eaa225e61696039380aedd)]:
  - @tanstack/solid-router@1.168.20
  - @tanstack/solid-start-client@1.166.36
  - @tanstack/solid-start-server@1.166.37

## 1.167.36

### Patch Changes

- Updated dependencies [[`f7f0025`](https://github.com/TanStack/router/commit/f7f00250f39cf0276a984558e5d427e9270d9635)]:
  - @tanstack/start-plugin-core@1.167.35

## 1.167.35

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.19
  - @tanstack/solid-start-client@1.166.35
  - @tanstack/solid-start-server@1.166.36
  - @tanstack/start-client-core@1.167.17
  - @tanstack/start-plugin-core@1.167.34
  - @tanstack/start-server-core@1.167.19

## 1.167.34

### Patch Changes

- Updated dependencies [[`a581680`](https://github.com/TanStack/router/commit/a581680a27530469751b8ab419ada9ce66da4ffe)]:
  - @tanstack/start-plugin-core@1.167.33

## 1.167.33

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.32

## 1.167.32

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.31

## 1.167.31

### Patch Changes

- Updated dependencies [[`105d056`](https://github.com/TanStack/router/commit/105d05691a247779a63e7b688aa1207cce619339)]:
  - @tanstack/solid-router@1.168.18
  - @tanstack/start-plugin-core@1.167.30
  - @tanstack/solid-start-client@1.166.34
  - @tanstack/solid-start-server@1.166.35

## 1.167.30

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.29

## 1.167.29

### Patch Changes

- Updated dependencies [[`0e2c900`](https://github.com/TanStack/router/commit/0e2c9003c18ae07c09969189c028f277ea562a7a)]:
  - @tanstack/start-server-core@1.167.18
  - @tanstack/solid-start-server@1.166.34
  - @tanstack/start-plugin-core@1.167.28
  - @tanstack/solid-router@1.168.17
  - @tanstack/solid-start-client@1.166.33
  - @tanstack/start-client-core@1.167.16

## 1.167.28

### Patch Changes

- Updated dependencies [[`812792f`](https://github.com/TanStack/router/commit/812792fbda3caf97b300770855cf5641252f413b)]:
  - @tanstack/start-plugin-core@1.167.27
  - @tanstack/start-server-core@1.167.17
  - @tanstack/solid-router@1.168.16
  - @tanstack/solid-start-client@1.166.32
  - @tanstack/solid-start-server@1.166.33
  - @tanstack/start-client-core@1.167.15

## 1.167.27

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.15
  - @tanstack/solid-start-client@1.166.31
  - @tanstack/solid-start-server@1.166.32
  - @tanstack/start-client-core@1.167.14
  - @tanstack/start-plugin-core@1.167.26
  - @tanstack/start-server-core@1.167.16

## 1.167.26

### Patch Changes

- Updated dependencies [[`d3f20fb`](https://github.com/TanStack/router/commit/d3f20fbe7acf69c3bd108c5ddc9748ad47690b04)]:
  - @tanstack/start-plugin-core@1.167.25

## 1.167.25

### Patch Changes

- Updated dependencies [[`6355bb7`](https://github.com/TanStack/router/commit/6355bb75f7637ba77f06a923c18fdaf37720bb48)]:
  - @tanstack/start-server-core@1.167.15
  - @tanstack/solid-router@1.168.14
  - @tanstack/solid-start-server@1.166.31
  - @tanstack/start-plugin-core@1.167.24
  - @tanstack/solid-start-client@1.166.30
  - @tanstack/start-client-core@1.167.13

## 1.167.24

### Patch Changes

- migrate createStore > createAtom for simpler API ([#7150](https://github.com/TanStack/router/pull/7150))

- Updated dependencies [[`459057c`](https://github.com/TanStack/router/commit/459057cd2d90cff20d20e51d4964b0a8c950555e)]:
  - @tanstack/start-client-core@1.167.12
  - @tanstack/start-server-core@1.167.14
  - @tanstack/solid-router@1.168.13
  - @tanstack/solid-start-client@1.166.29
  - @tanstack/solid-start-server@1.166.30
  - @tanstack/start-plugin-core@1.167.23

## 1.167.23

### Patch Changes

- Updated dependencies [[`f8ac427`](https://github.com/TanStack/router/commit/f8ac427000c3fec99225926e72f9f2fc7a37231f)]:
  - @tanstack/start-server-core@1.167.13
  - @tanstack/start-client-core@1.167.11
  - @tanstack/solid-start-server@1.166.29
  - @tanstack/start-plugin-core@1.167.22
  - @tanstack/solid-start-client@1.166.28

## 1.167.22

### Patch Changes

- Updated dependencies [[`2d53c05`](https://github.com/TanStack/router/commit/2d53c056ef0b203de8a28bc92c24e8e604205d52)]:
  - @tanstack/start-server-core@1.167.12
  - @tanstack/start-plugin-core@1.167.21
  - @tanstack/solid-start-server@1.166.28

## 1.167.20

### Patch Changes

- Updated dependencies [[`3384abc`](https://github.com/TanStack/router/commit/3384abcffd98a68eb254b11221834bcbcdebec31)]:
  - @tanstack/start-plugin-core@1.167.19

## 1.167.19

### Patch Changes

- Updated dependencies [[`540d221`](https://github.com/TanStack/router/commit/540d22100d33415a1ddc9eb193f6aeb8184da77f)]:
  - @tanstack/solid-router@1.168.12
  - @tanstack/solid-start-client@1.166.27
  - @tanstack/solid-start-server@1.166.27

## 1.167.18

### Patch Changes

- Updated dependencies [[`b29d64d`](https://github.com/TanStack/router/commit/b29d64de0c400183114c12f82183f80e37d9ea5c)]:
  - @tanstack/solid-router@1.168.11
  - @tanstack/solid-start-client@1.166.26
  - @tanstack/solid-start-server@1.166.26

## 1.167.17

### Patch Changes

- Updated dependencies [[`4b9ed6c`](https://github.com/TanStack/router/commit/4b9ed6c5cb5437df8607c605728c8338dd2eb02c)]:
  - @tanstack/solid-router@1.168.10
  - @tanstack/solid-start-client@1.166.25
  - @tanstack/solid-start-server@1.166.25

## 1.167.16

### Patch Changes

- Updated dependencies [[`f7e9c5e`](https://github.com/TanStack/router/commit/f7e9c5e323793d1b28c96871819c265fd28ae397)]:
  - @tanstack/start-client-core@1.167.10
  - @tanstack/start-server-core@1.167.10
  - @tanstack/solid-start-client@1.166.24
  - @tanstack/solid-start-server@1.166.24
  - @tanstack/start-plugin-core@1.167.18

## 1.167.15

### Patch Changes

- Updated dependencies [[`796406d`](https://github.com/TanStack/router/commit/796406da66cfb12b518bb3ca326c9d541368fb06)]:
  - @tanstack/solid-router@1.168.9
  - @tanstack/solid-start-client@1.166.23
  - @tanstack/solid-start-server@1.166.23
  - @tanstack/start-client-core@1.167.9
  - @tanstack/start-plugin-core@1.167.17
  - @tanstack/start-server-core@1.167.9

## 1.167.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.8
  - @tanstack/solid-start-client@1.166.22
  - @tanstack/solid-start-server@1.166.22
  - @tanstack/start-client-core@1.167.8
  - @tanstack/start-plugin-core@1.167.16
  - @tanstack/start-server-core@1.167.8

## 1.167.13

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.15

## 1.167.12

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.7
  - @tanstack/solid-start-client@1.166.21
  - @tanstack/solid-start-server@1.166.21
  - @tanstack/start-client-core@1.167.7
  - @tanstack/start-plugin-core@1.167.14
  - @tanstack/start-server-core@1.167.7

## 1.167.11

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.6
  - @tanstack/solid-start-client@1.166.20
  - @tanstack/solid-start-server@1.166.20
  - @tanstack/start-client-core@1.167.6
  - @tanstack/start-plugin-core@1.167.13
  - @tanstack/start-server-core@1.167.6

## 1.167.10

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.12

## 1.167.9

### Patch Changes

- Updated dependencies [[`cf5f554`](https://github.com/TanStack/router/commit/cf5f5542476137a81515099ad740747e84512f9a)]:
  - @tanstack/solid-router@1.168.5
  - @tanstack/solid-start-client@1.166.19
  - @tanstack/solid-start-server@1.166.19
  - @tanstack/start-client-core@1.167.5
  - @tanstack/start-plugin-core@1.167.11
  - @tanstack/start-server-core@1.167.5

## 1.167.8

### Patch Changes

- Fix the `server-entry` package export types path so published packages include the expected declaration files, and add build-time package validation to catch similar export issues during CI. ([#7035](https://github.com/TanStack/router/pull/7035))

## 1.167.7

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.4
  - @tanstack/solid-start-client@1.166.18
  - @tanstack/solid-start-server@1.166.18
  - @tanstack/start-client-core@1.167.4
  - @tanstack/start-plugin-core@1.167.10
  - @tanstack/start-server-core@1.167.4

## 1.167.6

### Patch Changes

- Updated dependencies [[`ed9c43d`](https://github.com/TanStack/router/commit/ed9c43df7ab8c679f6e6833d94651a0a091b9880)]:
  - @tanstack/start-plugin-core@1.167.9

## 1.167.5

### Patch Changes

- Updated dependencies [[`d81d21a`](https://github.com/TanStack/router/commit/d81d21ad05c9401bf54b24acd29401e1e4fd624c)]:
  - @tanstack/solid-router@1.168.3
  - @tanstack/start-plugin-core@1.167.8
  - @tanstack/start-server-core@1.167.3
  - @tanstack/solid-start-client@1.166.17
  - @tanstack/solid-start-server@1.166.17
  - @tanstack/start-client-core@1.167.3

## 1.167.4

### Patch Changes

- Updated dependencies [[`6077120`](https://github.com/TanStack/router/commit/6077120efa59125ab79a6aff7cdb54ddae986d25)]:
  - @tanstack/start-plugin-core@1.167.7

## 1.167.3

### Patch Changes

- Updated dependencies [[`c9e1855`](https://github.com/TanStack/router/commit/c9e18555f3a5531e96de8f574cfca9edcdb18e5c)]:
  - @tanstack/solid-start-client@1.166.16
  - @tanstack/start-client-core@1.167.2
  - @tanstack/start-server-core@1.167.2
  - @tanstack/solid-router@1.168.2
  - @tanstack/solid-start-server@1.166.16
  - @tanstack/start-plugin-core@1.167.6

## 1.167.2

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.167.5

## 1.167.1

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.168.1
  - @tanstack/solid-start-client@1.166.15
  - @tanstack/solid-start-server@1.166.15
  - @tanstack/start-client-core@1.167.1
  - @tanstack/start-plugin-core@1.167.4
  - @tanstack/start-server-core@1.167.1

## 1.167.0

### Minor Changes

- remove pendingMatches, cachedMatches ([#6704](https://github.com/TanStack/router/pull/6704))
  move to signal-based reactivity
  solid uses its own native signals

### Patch Changes

- Updated dependencies [[`0545239`](https://github.com/TanStack/router/commit/054523900b2ee19308e5a88417dadfc6923afe30)]:
  - @tanstack/start-client-core@1.167.0
  - @tanstack/start-server-core@1.167.0
  - @tanstack/solid-router@1.168.0
  - @tanstack/solid-start-client@1.166.14
  - @tanstack/solid-start-server@1.166.14
  - @tanstack/start-plugin-core@1.167.3

## 1.166.18

### Patch Changes

- Updated dependencies [[`0f585d5`](https://github.com/TanStack/router/commit/0f585d5289c8a3b11697caa9b2aa3015d37d776e)]:
  - @tanstack/start-plugin-core@1.167.2

## 1.166.17

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.167.5
  - @tanstack/solid-start-client@1.166.13
  - @tanstack/solid-start-server@1.166.13
  - @tanstack/start-client-core@1.166.13
  - @tanstack/start-plugin-core@1.167.1
  - @tanstack/start-server-core@1.166.13

## 1.166.16

### Patch Changes

- Updated dependencies [[`6651473`](https://github.com/TanStack/router/commit/6651473d028a55c70f3f54af37a12b4379b46813)]:
  - @tanstack/start-plugin-core@1.167.0

## 1.166.15

### Patch Changes

- Add @tanstack/intent AI agent skills and CLI entry points for Router and Start packages ([#6866](https://github.com/TanStack/router/pull/6866))

- Updated dependencies [[`940151c`](https://github.com/TanStack/router/commit/940151cbed0c76c92a5cf196c0905b17a956ca7e), [`d637152`](https://github.com/TanStack/router/commit/d6371529b5ab09af7d81463a6c4082b092411967)]:
  - @tanstack/solid-router@1.167.4
  - @tanstack/start-client-core@1.166.12
  - @tanstack/start-server-core@1.166.12
  - @tanstack/start-plugin-core@1.166.15
  - @tanstack/solid-start-client@1.166.12
  - @tanstack/solid-start-server@1.166.12

## 1.166.14

### Patch Changes

- Updated dependencies []:
  - @tanstack/solid-router@1.167.3
  - @tanstack/solid-start-client@1.166.11
  - @tanstack/solid-start-server@1.166.11
  - @tanstack/start-client-core@1.166.11
  - @tanstack/start-plugin-core@1.166.14
  - @tanstack/start-server-core@1.166.11

## 1.166.13

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

- Updated dependencies [[`838b0eb`](https://github.com/TanStack/router/commit/838b0eb9a8bbbb987a0a6972c1446e01423bbd7b)]:
  - @tanstack/solid-router@1.167.2
  - @tanstack/solid-start-client@1.166.10
  - @tanstack/solid-start-server@1.166.10
  - @tanstack/start-client-core@1.166.10
  - @tanstack/start-plugin-core@1.166.13
  - @tanstack/start-server-core@1.166.10

## 1.166.12

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))

- Updated dependencies [[`ef9b241`](https://github.com/TanStack/router/commit/ef9b241f3cfe95cee40daa96da669f0ffd4a971a)]:
  - @tanstack/solid-start-client@1.166.9
  - @tanstack/solid-start-server@1.166.9
  - @tanstack/start-client-core@1.166.9
  - @tanstack/start-plugin-core@1.166.12
  - @tanstack/start-server-core@1.166.9
  - @tanstack/solid-router@1.167.1

## 1.166.11

### Patch Changes

- fix: add `xmlns:xhtml` to generated sitemap ([#6920](https://github.com/TanStack/router/pull/6920))

- Updated dependencies [[`bfd6e62`](https://github.com/TanStack/router/commit/bfd6e62780f1cb96c210ae405723c5ebc22b10b0)]:
  - @tanstack/start-plugin-core@1.166.11

## 1.166.10

### Patch Changes

- Updated dependencies [[`6f297a2`](https://github.com/TanStack/router/commit/6f297a249424c0fd1c1a56aa4fc12c8217be7b6a)]:
  - @tanstack/solid-router@1.167.0
  - @tanstack/solid-start-client@1.166.8
  - @tanstack/solid-start-server@1.166.8
  - @tanstack/start-client-core@1.166.8
  - @tanstack/start-plugin-core@1.166.10
  - @tanstack/start-server-core@1.166.8

## 1.166.9

### Patch Changes

- Updated dependencies []:
  - @tanstack/start-plugin-core@1.166.9

## 1.166.8

### Patch Changes

- Updated dependencies [[`9a4d924`](https://github.com/TanStack/router/commit/9a4d924d2b60ffb0f7f3f8f11c95195222929870)]:
  - @tanstack/start-plugin-core@1.166.8
