# TanStack Start - Module Federation Example

Two TanStack Start apps composed at runtime with
[Module Federation](https://module-federation.io) through
[`@module-federation/tanstack`](https://github.com/module-federation/tanstack).

- `host/` (port 3000) owns the routes, the document and the server.
- `remote/` (port 3001) is a catalog app that exposes `ProductList` and
  `ProductDetail` as `catalog/ProductList` and `catalog/ProductDetail`.

The host renders the remote's components on the server, so their markup and
stylesheets are in the initial HTML, and they hydrate in the browser.

- [TanStack Start Docs](https://tanstack.com/start)
- [Module Federation Docs](https://module-federation.io)

## Getting Started

The host and the remote are two packages in one pnpm workspace. Create the
workspace file, then install and start both apps:

```sh
cp pnpm-workspace.yaml.example pnpm-workspace.yaml
pnpm install
pnpm dev
```

This starts both apps. Open the host at http://127.0.0.1:3000 and go to
Products. The remote also runs on its own at http://127.0.0.1:3001.

> **Working inside the TanStack Router repository?** `pnpm dev` serves the
> host's own pages there, but the remote's components do not render or hydrate,
> because `@tanstack/react-router` is a workspace link. Use
> `pnpm build && pnpm preview` instead. A standalone copy is not affected.

## Build

To build both apps for production and serve them:

```sh
pnpm build
pnpm preview
```

## How it works

- `tanstackStartModuleFederation()` goes before `tanstackStart()` in each
  `vite.config.ts`. The remote declares `exposes`, the host declares `remotes`.
- React and TanStack Router are shared singletons, so the remote's `<Link>`
  navigates with the host's router and its state hooks use the host's React.
- The host sets `shareStrategy: 'loaded-first'`, so it contacts the remote when
  a route first uses it, not at startup.
- Components are created with `lazyRemote`, which retries after a failure, and
  render inside `RemoteBoundary`, so an offline remote shows a fallback instead
  of failing the route.
- Each host route calls the component's `preload()` and `getRemoteStylesheets()`
  in its `loader` (see `host/src/catalog.ts`). That puts the remote's markup and
  stylesheet links in the server response. In development, Vite injects CSS from
  JavaScript, so there are no stylesheets to link.
- `host/src/remotes.d.ts` types the exposed modules. Route params stay typed in
  the host and are passed to the remote as props.
- The remote mirrors the host's `/products` paths, so its links work both
  standalone and inside the host.
