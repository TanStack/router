import { useRouterStore } from './routerStores'
import { useRouter } from './useRouter'

export function useCanGoBack() {
  const router = useRouter()
  return useRouterStore(
    router,
    router.stores.location,
    (location) => location.state.__TSR_index !== 0,
  )
}
