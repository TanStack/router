---
id: skew-protection
title: Skew Protection
---

Skew protection keeps open tabs working after you deploy. Requests carry the ID of the deployment that served the page, so your hosting platform can route them back to it.

## Enable Skew Protection

You need:

- Vite 8.5 or later. Skew protection is currently not available with Rsbuild.
- A hosting platform whose Vite plugin provides deployment metadata. Check your platform's documentation, as you may also need to turn on skew protection there.

Add your platform's plugin next to TanStack Start:

```ts title="vite.config.ts"
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { yourPlatform } from 'your-platform/vite'

export default defineConfig({
  plugins: [yourPlatform(), tanstackStart(), viteReact()],
})
```

There is nothing to configure in Start. It finds the metadata when you run `vite build`, and does nothing in development.

To check that it works, open your deployed app and look at the browser's network panel. Files under `/assets` should have the deployment ID in their query string, and server function calls should have it in a header or the query string. If they don't, look for `[deployment-metadata]` warnings in your build output.

## What Is Protected

| Request                                                     | Protected                 |
| ----------------------------------------------------------- | ------------------------- |
| JavaScript chunks, CSS and imported assets                  | Yes                       |
| Server function calls                                       | Yes                       |
| [Static server function](./static-server-functions) results | Yes                       |
| Forms that post to `serverFn.url`, including without JS     | Yes                       |
| Your own `fetch` calls, such as to server routes            | No (later implementation) |
| Hard-coded URLs, such as `<img src="/logo.png">`            | No                        |

This table assumes that your platform accepts the deployment ID in the query string. If it only accepts a header, only server function calls are protected, because browsers can't add custom headers when they load assets or submit forms.

CSS loaded by React Server Components is not protected yet.

## Using `experimental.renderBuiltUrl`

If your Vite config sets `experimental.renderBuiltUrl`, for example to [serve imported assets from a CDN](./cdn-asset-urls#what-this-does-not-rewrite), Start can't add the deployment ID to built URLs. Server functions and forms stay protected, but chunks, CSS and other assets don't, and the build prints a warning.

What to do depends on where old files live after a deploy:

- **Your CDN or storage bucket keeps them:** you don't need to change anything. Built filenames contain a content hash, so old tabs can still load the files they need. Keep old files for as long as you expect tabs to stay open.
- **Your CDN fetches files from your hosting platform:** move the logic into a plugin `renderBuiltUrl` hook, which works together with Start's. Make sure your CDN forwards the query string and includes it in the cache key.

```ts title="vite.config.ts"
import type { Plugin } from 'vite'

function cdnAssets(): Plugin {
  return {
    name: 'cdn-assets',
    renderBuiltUrl: {
      filter: { type: ['asset'] },
      handler(url) {
        if (url.type === 'raw') {
          return url
        }

        return {
          type: 'url',
          value: {
            ...url.value,
            protocol: 'https:',
            hostname: 'cdn.example.com',
          },
        }
      },
    },
  }
}
```

Add `cdnAssets()` to `plugins` and remove `experimental.renderBuiltUrl`.

> [!WARNING]
> Keep the `asset` filter. If this hook also changes the URLs of JavaScript chunks, they no longer match the URLs Start renders, and the browser can run the same chunk twice. To serve chunks from a CDN, use [`transformAssets`](./cdn-asset-urls).

## For Platforms

Start reads the `VDM0001` request metadata that a Vite plugin exposes through `api['vite/deploymentMetadata']`:

```ts
import type { Plugin } from 'vite'
import type { DeploymentParticipant } from '@vitejs/deployment-metadata-types'

const deploymentMetadata: DeploymentParticipant = {
  id: 'your-platform',
  getMetadata: () => [
    {
      id: 'VDM0001',
      version: 1,
      value: process.env.DEPLOYMENT_ID ?? '',
      carriers: [
        { type: 'header', name: 'x-deployment-id' },
        { type: 'query', name: 'dpl' },
      ],
      enable({ carriers }) {
        // Turn on routing for the carrier types Start uses.
      },
    },
  ],
}

export function yourPlatform(): Plugin {
  return {
    name: 'your-platform',
    api: { 'vite/deploymentMetadata': deploymentMetadata },
  }
}
```

The `value` is public: it ends up in URLs and in the client bundle. If it is empty, Start turns skew protection off and prints a warning.

### Which Carriers to Offer

**Offer both a header and a query parameter, with the header first.** Start goes through your list in order and uses the first carrier that works for each kind of request:

| Carrier | Server function calls | Assets and chunks | Form posts |
| ------- | --------------------- | ----------------- | ---------- |
| Header  | Yes                   | No                | No         |
| Query   | Yes                   | Yes               | Yes        |
| Cookie  | Not yet               | Not yet           | Not yet    |

- **Header:** best for server function calls, because it keeps their URLs clean. It can't cover anything else.
- **Query:** the only carrier that covers every kind of request. If you support just one, choose this.
- **Cookie:** not supported yet, but planned for a later release. Until then Start skips cookie carriers, and skew protection is off if you offer nothing else.

`enable()` is called during the build with the carrier types Start uses, such as `{ carriers: ['query', 'header'] }`. It is not called if Start can't use any of them.
