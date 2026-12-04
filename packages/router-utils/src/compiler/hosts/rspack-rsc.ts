/**
 * What the hosts rely on of Rspack's RSC plugin (`rspack.experiments.rsc`,
 * a builtin: none of it is in Rspack's JS or its types) beyond its public
 * `Layers` (which the Rsbuild host reads from Rspack). One module: an Rspack
 * minor that changes one of these is found here.
 *
 * WORKAROUND(rspack): seen on 2.2.9 and 2.3.3; upstream: none filed (a
 * public hook after the client handoff is web-infra-dev/rspack#16786). Each
 * goes when Rspack publishes the fact (a hook, a predicate, a constant):
 * read that instead; the Rsbuild RSC suites (`react-start-rsc` integration,
 * `start-plugin-core` `rsc-*`) must pass unchanged.
 */

/**
 * The `finishMake` stage at which the RSC server plugin starts the client
 * compiler's make and hands the client references off, once: a tap before
 * it settles the modules that can bring client references, one after it
 * reads the client's handoff.
 */
export const RSPACK_RSC_HANDOFF_STAGE = 0

/**
 * The query under which the RSC server plugin requests a `'use server-entry'`
 * module's original content, appended to the request with a second `?`.
 */
export const RSPACK_RSC_PROXY_QUERY = 'rsc-server-entry-proxy'

/**
 * Whether a connection is the RSC plugin's client reference: the module
 * that lists a server component's `'use client'` imports for the client (no
 * file of its own) imports each of them through one. A component it holds
 * is in the app as an entry's module is: the server component that renders
 * it is. Other file-less holders (a container's exposes, a shared provide)
 * stay outside the app on purpose: the dependency's type tells them apart,
 * not their shape.
 */
export function isClientReference(c: { dependency?: unknown }): boolean {
  return (
    (c.dependency as { type?: unknown } | undefined)?.type ===
    'rsc client reference'
  )
}
