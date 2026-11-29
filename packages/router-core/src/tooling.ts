/**
 * The helpers build tooling (the route generator, the Start plugin) needs.
 * Keep its modules off `utils`: under Node's conditions, `utils` loads the
 * router (through `isServer/server`), entering its import cycle midway.
 */
export { rootRouteId } from './root'
export { cleanPath, joinPaths, trimPathLeft, trimPathRight } from './path'
export {
  getStylesheetHref,
  resolveManifestAssetLink,
  resolveManifestCssLink,
} from './manifest'
