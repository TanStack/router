// Development/test mode - returns undefined so fallback to router.isServer is used
// @internal
export const isServer: boolean | undefined = undefined
/** @internal */
export { loadServerRoute } from '../load-server'
