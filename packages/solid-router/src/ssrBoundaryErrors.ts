const ssrBoundaryErrors = new WeakSet<object>()

export function markSsrBoundaryError(error: unknown): void {
  if (
    (typeof error === 'object' && error !== null) ||
    typeof error === 'function'
  ) {
    ssrBoundaryErrors.add(error)
  }
}

export function isMarkedSsrBoundaryError(value: Error): boolean {
  if (ssrBoundaryErrors.has(value)) {
    return true
  }
  const cause = value.cause
  return (
    ((typeof cause === 'object' && cause !== null) ||
      typeof cause === 'function') &&
    ssrBoundaryErrors.has(cause)
  )
}
