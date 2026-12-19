import { focus, hover, intent } from '@tanstack/react-router/triggers'
import type { LoaderFnContext } from '@tanstack/react-router'

window.productMarks.push('product:loader-import')

export function loadProduct({
  deps,
  preload,
  preloadTrigger,
}: Pick<LoaderFnContext, 'preload' | 'preloadTrigger'> & {
  deps: { item?: number }
}) {
  window.productMarks.push('product:loader-call')
  if (preloadTrigger === hover) {
    window.productMarks.push('product:trigger:hover')
  } else if (preloadTrigger === focus) {
    window.productMarks.push('product:trigger:focus')
  } else if (preloadTrigger === intent) {
    window.productMarks.push(`product:intent:${deps.item}`)
  }
  return preload ? 'Preloaded product' : 'Navigated product'
}
