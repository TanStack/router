---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

React, Solid and Vue share the code for the tags of `head` and `scripts`, so all of them render the same tags in the same order.

Fixes:

- `onLoad` and `onError` of `scripts` are called for scripts that the browser adds.
- An inline script that the server has rendered does not run a second time in the browser when the page has a content security policy with a nonce.
- A `nonce` of a link, style or script takes precedence over `ssr.nonce` of the router. React and Solid used to drop it.
- A script that is only data and has a `src`, for example with `type="text/partytown"`, is in the document after a navigation in the browser, and React keeps it after hydration.
- An inline script does not run when the page hydrates if a tool has changed its `type`, for example to ask the visitor for consent first.
- In React, the scripts of a layout do not run again when the scripts of its pages change, and a script that is only data renders once when the page hydrates.
- In Solid, a head tag keeps what a script has changed before the page hydrates, for example the `theme-color`.

Fixes in Vue:

- The browser keeps the page of the server. It used to render the whole page a second time right after hydration: every component was set up twice, and the focus and typed text were lost.
- The title and the meta tags of the server leave the document together with their page, and no head tag is there twice.
- A head tag that the browser renders differently than the server, for example a `theme-color` from `localStorage`, replaces the one of the server.
- The scripts of a page run whenever the page is visited, and their elements leave with it. They did not run at all when the previous page had a script in the same place.
- `styles` of `head` are rendered, and all head tags get the nonce of the router.
- Attributes of `<Body>`, for example `class`, are no longer repeated on an element inside of it.
- `RouterServer` and `RouterClient` work. As in React, they render only the app: the root route renders the document, with `<Html>` and `<Body>`.

Changes:

- `@tanstack/solid-router` does not depend on `@solidjs/meta` any more. If your app imports `@solidjs/meta` itself, add it to the dependencies of your app.
- In Solid and Vue, the title of the route is always the first `<title>` of the document, so it hides one in your `index.html`.
- In Solid, the server renders the scripts of `head` in the `<head>`. Move a script that uses `document.body` to `scripts`.
- In Solid, scripts that are only data, for example `application/json`, are in the `<head>`. In Vue, they go there when a navigation in the browser adds them.
- In Solid and Vue, the server adds the attribute `data-tsr-tag` to the tags of the routes, and the browser finds them by it.
- In Vue, `<HeadContent />` puts its tags at the end of the `<head>` wherever it is rendered, and a stylesheet in the `links` of a route leaves with its page. Other elements that you write into the `<head>` of your document stay as the server rendered them. Components there still work.
- In Vue, an attribute of the page that differs between the server and the browser keeps the value of the server, as in every Vue app with SSR, because the browser does not render the page again. Render such a value after hydration, for example inside of `<ClientOnly>`.

Removed internals: `appendUniqueUserTags()` and the `nonce` prop of `Asset`. Use `attrs.nonce` instead.
