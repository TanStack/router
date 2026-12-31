import { cleanPath, trimPath } from './path'
import type { LocationRewrite } from './router'

/** Compose multiple rewrite pairs into a single in/out rewrite. */
export function composeRewrites(rewrites: Array<LocationRewrite>) {
  return {
    input: ({ url }) => {
      for (const rewrite of rewrites) {
        url = executeRewriteInput(rewrite, url)
      }
      return url
    },
    output: ({ url }) => {
      for (let i = rewrites.length - 1; i >= 0; i--) {
        url = executeRewriteOutput(rewrites[i], url)
      }
      return url
    },
  } satisfies LocationRewrite
}

/**
 * Create a rewrite pair that strips/adds a basepath on input/output. A custom
 * rewrite only sees URLs without the basepath.
 */
export function rewriteBasepath(
  basepath: string,
  caseSensitive?: boolean,
  rewrite?: LocationRewrite,
) {
  const prefix = `/${trimPath(basepath)}`
  const fold = (path: string) => (caseSensitive ? path : path.toLowerCase())
  const start = fold(`${prefix}/`)

  return {
    input: ({ url }) => {
      // The slash at the end lets the basepath itself match: /my-app -> /
      if (fold(`${url.pathname}/`).startsWith(start)) {
        url.pathname = url.pathname.slice(prefix.length) || '/'
      }
      return executeRewriteInput(rewrite, url)
    },
    output: ({ url }) => {
      url = executeRewriteOutput(rewrite, url)
      url.pathname = cleanPath(prefix + url.pathname)
      return url
    },
  } satisfies LocationRewrite
}

/** Makes a function that runs one side of a rewrite, if there is one. */
function executeRewrite(side: 'input' | 'output') {
  return (rewrite: LocationRewrite | undefined, url: URL): URL => {
    const result = rewrite?.[side]?.({ url })
    return result instanceof URL ? result : result ? new URL(result) : url
  }
}

/** Execute a location input rewrite if provided. */
export const executeRewriteInput = /* @__PURE__ */ executeRewrite('input')

/** Execute a location output rewrite if provided. */
export const executeRewriteOutput = /* @__PURE__ */ executeRewrite('output')
