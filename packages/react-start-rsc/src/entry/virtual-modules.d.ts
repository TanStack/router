// Type declarations for virtual modules used in RSC entry
// These modules are provided by the active bundler adapter at runtime

declare module '#tanstack-start-server-fn-resolver' {
  export type ServerFnLookupAccess = { origin: 'client' } | { origin: 'server' }

  export type ServerFn = (...args: Array<any>) => Promise<any>
  /** Returns the function itself when its module is already loaded. */
  export function getServerFnById(
    id: string,
    access: ServerFnLookupAccess,
  ): ServerFn | Promise<ServerFn>
}
