# React Start with styled-components

Run `pnpm dev` and open the URL printed by Vite. Disable JavaScript and reload. The counter should already be purple. Enable JavaScript, reload, and click the button to increment the count.

## How it works

- `vite.config.ts` uses the styled-components Babel plugin to generate matching component IDs on the server and client.
- `src/server.tsx` creates a new `ServerStyleSheet` for each render. It renders the page to a string so it can insert the collected styles into the document head before sending the response. This example buffers the page instead of streaming it.
- The `finally` block seals the sheet even if rendering fails.

## Test the production build

From this directory, run `pnpm exec playwright install chromium`, `pnpm build`, then `pnpm test:e2e`.
