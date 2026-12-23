/**
 * Reads the options a route object was created with. `options` is not part of
 * a route's public type; these tests read it to see which options the Start
 * compiler kept in each build.
 */
export function routeOptions(route: object): Record<string, any> {
  return (route as { options: Record<string, any> }).options
}
