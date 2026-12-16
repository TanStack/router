import { focus, hover } from '@tanstack/react-router/triggers'
import type { LoaderFnContext } from '@tanstack/react-router'

performance.mark('product:loader-import')

export function loadProduct({
  preload,
  preloadTrigger,
}: Pick<LoaderFnContext, 'preload' | 'preloadTrigger'>) {
  performance.mark('product:loader-call')
  if (preloadTrigger === hover) {
    performance.mark('product:trigger:hover')
  } else if (preloadTrigger === focus) {
    performance.mark('product:trigger:focus')
  }
  return preload ? 'Preloaded product' : 'Navigated product'
}
