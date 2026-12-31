/** Matches Solid.ErrorBoundary without changing the value exposed by the router. */
export const asError = (thrown: unknown) =>
  thrown instanceof Error
    ? thrown
    : new Error(typeof thrown === 'string' ? thrown : 'Unknown error', {
        cause: thrown,
      })
