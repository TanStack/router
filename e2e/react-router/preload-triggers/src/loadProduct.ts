import type { LoaderFnContext } from '@tanstack/react-router'

window.productMarks.push('product:loader-import')

export function loadProduct({
  deps,
  preload,
}: Pick<LoaderFnContext, 'preload'> & {
  deps: { item?: number }
}) {
  window.productMarks.push('product:loader-call')
  if (preload) {
    window.productMarks.push(`product:preload:${deps.item ?? 'default'}`)
  }
  return preload ? 'Preloaded product' : 'Navigated product'
}
