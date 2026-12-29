import { getRemoteStylesheets } from '@module-federation/tanstack/runtime'

type PreloadableRemote = {
  preload: () => Promise<unknown>
}

// Loads a catalog component and its stylesheets before the route renders, so
// both are in the server response. Failures are caught because an unavailable
// remote must not fail the route: RemoteBoundary shows a fallback in the browser.
export async function preloadCatalog(
  specifier: `catalog/${string}`,
  component: PreloadableRemote,
) {
  const [stylesheets] = await Promise.all([
    getRemoteStylesheets(specifier).catch(() => []),
    component.preload().catch(() => null),
  ])
  return { stylesheets }
}

export function stylesheetLinks(stylesheets: Array<string> | undefined) {
  return stylesheets?.map((href) => ({ rel: 'stylesheet', href }))
}
