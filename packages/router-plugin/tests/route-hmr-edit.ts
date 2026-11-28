import type { EditResult, RouteHmrPageOptions } from './route-hmr-page'
import type { RouterFixtures } from './test'

export const inPlace = { reloaded: false, errors: [] }

/** Opens `route('v1')` at `file`, edits it to `route('v2')`: the edit's result. */
export async function editRoute(
  openRouteHmrPage: RouterFixtures['openRouteHmrPage'],
  {
    file,
    route,
    shows,
    ...options
  }: Partial<RouteHmrPageOptions> & {
    file: string
    route: (version: string) => string
    shows: (version: string) => string
  },
): Promise<EditResult> {
  const app = await openRouteHmrPage({
    ...options,
    files: { ...options.files, [file]: route('v1') },
    ready: shows('v1'),
  })
  return app.edit({ [file]: route('v2') }, shows('v2'))
}
