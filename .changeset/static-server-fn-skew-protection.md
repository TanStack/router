---
'@tanstack/react-start': minor
'@tanstack/solid-start': minor
'@tanstack/vue-start': minor
'@tanstack/start-plugin-core': minor
'@tanstack/start-client-core': minor
'@tanstack/start-server-core': minor
'@tanstack/start-static-server-functions': minor
---

Add skew protection, which keeps open tabs working after you deploy. When your hosting platform's Vite plugin provides deployment metadata, Start sends the ID of the deployment that served the page, so the platform can route requests back to it. There is nothing to configure in Start.

- Built JavaScript, CSS and imported assets have the deployment ID in their URL.
- Server function calls, static server function results and forms that post to `serverFn.url` send it too.
- What is covered depends on whether your platform accepts the ID in a header, the query string or both.
- Skew protection is not available with Rsbuild yet.

**Start's Vite plugin now requires Vite 8.5.0-beta.0 or later** (before: 8.0.0), also if you don't use skew protection. Upgrade `vite` together with Start. Rsbuild projects are not affected.
