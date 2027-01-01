---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
'@tanstack/start-client-core': major
'@tanstack/start-server-core': major
'@tanstack/react-start': major
'@tanstack/solid-start': major
'@tanstack/vue-start': major
---

`redirect()` no longer returns a `Response`. It returns an object that holds the options, and the server creates the HTTP response when it replies. Update the router and the Start packages together.

Search your code for places that use a redirect as a `Response`, in particular for `instanceof Response`:

- Test for a redirect with `isRedirect(value)`. `value instanceof Response` is `false`, and TypeScript does not report it: a `catch` block that rethrows redirects this way swallows them now.
- Pass the status and the headers up front: `redirect({ to: '/login', statusCode: 303, headers })`. `value.status` and `value.headers` are gone. `value.options` holds what was passed, without a default for `statusCode`.
- A function that has to return a `Response` cannot return `redirect()`: a custom server entry, its render callback, `failureResponse` of the CSRF middleware, or a handler that you annotated with `Response`. Remove the annotation, or return `new Response(null, { status: 307, headers: { Location: '/login' } })`. Routes, server routes, server functions and middleware return or throw `redirect()` as before, but middleware cannot assign it to `result.response`. A server entry made with `createServerEntry` can still throw `redirect({ href })`.
- Request middleware of TanStack Start gets the reply to a redirect from `next()`: a response with its status and `Location`, or for the call of a server function the JSON reply with status `200` that the client decodes. `isRedirect(result.response)` is `false` there.

Fixes:

- The call of a server function rejects with the reason when its redirect cannot be followed, for example `redirect({ to: '../login' })`. It used to resolve with `undefined`.
- The call of a server function on the server rejects when the handler returns a redirect, like a call in the browser. It used to resolve with the redirect. The type of the result no longer contains it.
- `redirect({ href })` takes characters outside of Latin-1, for example `https://ja.wikipedia.org/wiki/日本`. It used to throw a `TypeError`.
- Requests can share the options of their redirects, for example `const toLogin = { to: '/login' }`. The second request used to go to the URL of the first one, also when it had another base path or a rewrite for another language. Still call `redirect()` for each request: the router writes the URL into the redirect.
