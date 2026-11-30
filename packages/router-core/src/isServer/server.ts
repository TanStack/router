// @internal
export const isServer = process.env.NODE_ENV === 'test' ? undefined : true
/** @internal */
export { loadServerRoute } from '../load-server'
