import { getStartContext } from '@tanstack/start-storage-context'
import { createServerOnlyFn } from '@tanstack/start-fn-stubs'

// @internal
export const getStartContextServerOnly = createServerOnlyFn(getStartContext)
