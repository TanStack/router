import {
  Link,
  createNativeScriptRouter,
  createRootRoute,
  createRoute,
} from '../src'

const rootRoute = createRootRoute()
const itemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/items/$itemId',
})
const router = createNativeScriptRouter({
  routeTree: rootRoute.addChildren([itemRoute]),
})

const ItemLink = Link<typeof router, string, '/items/$itemId'>

// @ts-expect-error The destination requires an itemId param.
void (<ItemLink to="/items/$itemId" />)
void (<ItemLink to="/items/$itemId" params={{ itemId: '42' }} />)
void (
  <ItemLink
    to="/items/$itemId"
    // @ts-expect-error The destination has no postId param.
    params={{ postId: '42' }}
  />
)
