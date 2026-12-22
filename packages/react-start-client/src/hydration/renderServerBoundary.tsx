import * as React from 'react'

export function renderServerBoundary(
  children: React.ReactNode,
  fallback: React.ReactNode,
) {
  return (
    <div>
      <React.Suspense fallback={fallback}>{children}</React.Suspense>
    </div>
  )
}
