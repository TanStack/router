/** `loadRoute`'s page and hosts close when the test file ends. */
import { afterAll } from 'vitest'
import { closeRouteHosts } from './route-app'

afterAll(closeRouteHosts)
