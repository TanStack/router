import * as Vue from 'vue'
import { isServer } from '@tanstack/router-core/isServer'
import { Body } from './Body'
import { useHydrated } from './ClientOnly'

/** The nodes in the slot of an element, also those in lists and conditions. */
const flatten = (child: any): Array<Vue.VNode> =>
  Array.isArray(child)
    ? child.flatMap(flatten)
    : child?.type === Vue.Fragment
      ? flatten(child.children)
      : child?.type
        ? [child]
        : []

const isComponent = ({ type }: Vue.VNode) =>
  typeof type === 'object' || typeof type === 'function'

/**
 * Renders components in the `<head>`. `Vue.Teleport` can do it, too, but adds
 * 3 kB to every app. Vue updates the nodes where it finds them.
 */
const InHead = Vue.defineComponent({
  name: 'InHead',
  setup(_, { slots }) {
    const hydrated = useHydrated()
    const instance = Vue.getCurrentInstance()!
    const moveTo = (parent: Node) => {
      const { el, anchor } = instance.subTree
      let node: Node | null = el as Node
      while (node && node.parentNode !== parent) {
        const next: Node | null = node === anchor ? null : node.nextSibling
        parent.appendChild(node)
        node = next
      }
    }
    Vue.onUpdated(() => moveTo(document.head))
    Vue.onUnmounted(() => moveTo(new DocumentFragment()))
    return () => (hydrated.value ? slots.default!() : null)
  },
})

/**
 * The document. The browser only takes over the page, which `<Body>` renders,
 * and the components in `<head>`.
 */
export const Html = Vue.defineComponent({
  name: 'Html',
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      if (isServer ?? typeof window === 'undefined') {
        return Vue.h('html', attrs, slots.default?.())
      }
      const children = flatten(slots.default?.())
      return [
        children.find(({ type }) => type === Body) ??
          children.find(isComponent),
        Vue.h(InHead, null, () =>
          flatten(
            children.find(({ type }) => type === 'head')?.children,
          ).filter(isComponent),
        ),
      ]
    }
  },
})
