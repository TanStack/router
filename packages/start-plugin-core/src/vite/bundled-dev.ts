import type { DevEnvironment } from 'vite'

/**
 * WORKAROUND(vite): Vite 8.4.0's full-bundle dev (`experimental.bundledDev`)
 * gives a server no public API to wait for the bundled client's latest
 * output or to name the files it serves. This reads its private
 * `devEngine`, and Start's dev manifest names the runtime and the entry by
 * the URLs Vite 8.4.0 serves them at (`bundledDevClient.mjs`,
 * `assets/index.js`: fixed, whatever the app's `assetsDir` or
 * `entryFileNames`).
 * upstream: https://github.com/vitejs/vite/issues/22991 (open)
 * Remove it once Vite has that API: wait through it here, and read the two
 * URLs from it in `start-manifest-plugin/plugin.ts` (`devClientRuntime`,
 * `getDevClientEntry`). `start-dev-bundled-freshness.test.ts` and
 * `start-dev-bundled-route-styles.test.ts` must pass after.
 */
export async function ensureLatestClientBuild(environment: DevEnvironment) {
  await environment.bundledDev!['devEngine'].ensureLatestBuildOutput()
}
