import { redirect } from '@tanstack/react-router'
import { createMiddleware } from '@tanstack/react-start'

// Not part of the app. The build type-checks it: server code knows the routes
// of the app where it returns a redirect.
createMiddleware().server(() => redirect({ to: '/api/head-fallback' }))
// @ts-expect-error The app has no such route.
createMiddleware().server(() => redirect({ to: '/api/missing' }))
