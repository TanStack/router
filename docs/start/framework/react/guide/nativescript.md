---
id: nativescript
title: NativeScript
---

TanStack Start can compile the React client side of a Start app for NativeScript
while the normal Start server remains deployed as the server-function host.
Route definitions, loaders, params, search state, and server functions are
shared with the web client. Screen rendering uses native iOS and Android views.

Read the [Router NativeScript integration](../../../../router/integrations/nativescript.md)
for native stack behavior and route options.

## Initialize

From a React Start app:

```sh
npx @tanstack/router-cli@latest native init
```

NativeScript 9.1 integrates the Vite dev server, including HMR, directly into
the CLI, so the generated scripts are plain `ns debug` commands:

```sh
npm run ios
npm run android
```

Run the normal Start dev server (`npm run dev`) in a second terminal when
screens call server functions during development; it hosts them on the
configured Start port.

The Android emulator reaches the host server through `10.0.2.2`. The iOS
simulator uses `127.0.0.1`. A physical device needs a reachable LAN or deployed
URL.

## Hot module replacement

An edit to a route, a screen, or any module a route imports updates the route
components on the open native pages in place: the adapter re-evaluates the
affected route modules, swaps each route's `component`, and remounts the pages,
with no rebuild or app restart. Router state, loader data and the native stack
are kept; React state inside the remounted pages resets.

Only route components are replaced. Changes to a `loader`, `beforeLoad`,
`validateSearch`, `native` options, or any other route option take effect after
restarting the app.

The update channel needs `@valor/nativescript-websockets`, which `native init`
adds. Android reaches the HMR dev server through `adb reverse` on `127.0.0.1`,
so the generated cleartext allowlist includes that host.

## Compiler setup

The generated `vite.native.config.ts` composes NativeScript React with Start's
standalone native client compiler:

```ts
import { getCliFlags } from '@nativescript/vite'
import { reactConfig } from '@nativescript/vite/react'
import { tanstackStartNativeScript } from '@tanstack/react-start/plugin/nativescript'
import { defineConfig, mergeConfig } from 'vite'

function isAndroidBuild(): boolean {
  // NATIVESCRIPT_BUNDLER_ENV is checked first: the CLI injects it into the
  // integrated dev-server process, where the argv --env flags may be absent.
  try {
    const env = JSON.parse(process.env.NATIVESCRIPT_BUNDLER_ENV ?? '{}')
    if (env.android) {
      return true
    }
    if (env.ios || env.visionos) {
      return false
    }
  } catch {
    // fall through to the argv flags
  }
  return Boolean(getCliFlags().android)
}

function getServerFnBase(mode: string): string {
  const configured = process.env.TSS_SERVER_FN_BASE
  if (configured) {
    return configured
  }
  if (mode === 'production') {
    throw new Error(
      'Set TSS_SERVER_FN_BASE to the deployed absolute Start server-function URL before building the native app.',
    )
  }
  return isAndroidBuild()
    ? 'http://10.0.2.2:3000/_serverFn/'
    : 'http://127.0.0.1:3000/_serverFn/'
}

export default defineConfig(({ mode }) =>
  mergeConfig(reactConfig({ mode }), {
    plugins: [
      tanstackStartNativeScript({
        serverFnBase: getServerFnBase(mode),
        serverFnMode: mode === 'production' ? 'build' : 'dev',
        nativeRootRoute: 'src/native/root-route.tsx',
      }),
    ],
  }),
)
```

`serverFnBase` must be an absolute HTTP or HTTPS URL ending at the Start
server-function endpoint. A production app must use the deployed server URL;
the compiler rejects a relative URL.

The endpoint is chosen in this order:

1. `TSS_SERVER_FN_BASE`, when set to a non-empty value. It overrides everything
   else, for example with a LAN URL for a physical device. An empty value counts
   as unset.
2. The URL passed to `native init --server-fn-base <url>`. The generated
   `getServerFnBase` falls back to it in development and release builds alike,
   so a release build does not require `TSS_SERVER_FN_BASE`. The example above
   was generated without this flag, so its release build throws instead.
3. In development only, the emulator and simulator defaults shown above.

The defaults use port 3000. `native init --server-port <port>` writes that port
into both URLs instead; when copying this example, replace `3000` with the port
your Start dev server listens on.

The plugin performs three jobs:

- generates the React route tree from the shared routes directory into a
  `-native` sibling of the web route tree (`src/routeTree.gen-native.ts` by
  default, or next to `generatedRouteTree` from `tsr.config.json`), which
  native builds use in place of the web tree. The web build appends Start's SSR
  types to `routeTree.gen.ts`, so a native watcher writing the same file would
  keep the two dev servers rebuilding each other. Setting
  `router.generatedRouteTree` chooses the native tree file instead.
- applies the NativeScript renderer and `-native` module resolver
- runs Start's client transform with the same deterministic server-function IDs
  used by the deployed Start server

Server handler bodies are removed from the native client bundle and replaced
with RPC calls.

## Native entry

Initialize Start's native fetch behavior before mounting the router:

```tsx title="src/native/index.tsx"
import { startNativeScriptApp } from '@tanstack/react-nativescript-router'
import { configureNativeScriptStart } from '@tanstack/react-start/nativescript'
import { getRouter } from '../router'

void startNativeScriptApp({
  router: getRouter(),
  initialize: () => configureNativeScriptStart(),
})
```

`configureNativeScriptStart` installs a native-safe server-function fetch
wrapper, including the `Origin` header expected by Start's CSRF validation.

## Server functions

No native-specific server-function definition is required:

```ts
import { createServerFn } from '@tanstack/react-start'

export const getAccount = createServerFn({ method: 'GET' }).handler(async () =>
  loadAccount(),
)
```

The web build keeps normal Start behavior. In the NativeScript build, app
imports of `@tanstack/react-start` resolve to the native client entry and calls
are sent to `serverFnBase`.

## Production builds

Set the deployed endpoint before invoking a release build:

```sh
TSS_SERVER_FN_BASE=https://app.example.com/_serverFn/ ns build ios --release
TSS_SERVER_FN_BASE=https://app.example.com/_serverFn/ ns build android --release
```

Android release builds require all four `--key-store-*` options. Add
`--for-device` and the appropriate iOS signing options when producing an iOS
device build.

NativeScript platform signing, App Store configuration, Android manifests, and
device permissions remain standard NativeScript responsibilities. The
initializer copies the official NativeScript iOS and Android resource template
as a starting point.
