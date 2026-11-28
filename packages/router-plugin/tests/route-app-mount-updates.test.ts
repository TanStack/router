/**
 * Control of `route-app.ts`'s renderers: what a route component changes in
 * its mount hook (React's `useEffect`, Solid's `onMount`, Vue's `onMounted`)
 * is in the HTML they return, as a user sees it once the framework flushed
 * the update (Astra, review of chunk 7: Vue's update was read before
 * Vue's `nextTick`).
 */
import { expect, it } from 'vitest'
import { loadRoute } from './route-app'
import type { TargetFramework } from './route-app'

const components: Record<TargetFramework, string> = {
  react: `import { useEffect, useState } from 'react'
const Page = () => {
  const [state, setState] = useState('initial')
  useEffect(() => setState('mounted'), [])
  return <p>{state}</p>
}`,
  solid: `import { createSignal, onMount } from 'solid-js'
const Page = () => {
  const [state, setState] = createSignal('initial')
  onMount(() => setState('mounted'))
  return <p>{state()}</p>
}`,
  vue: `import { defineComponent, onMounted, ref } from 'vue'
const Page = defineComponent(() => {
  const state = ref('initial')
  onMounted(() => {
    state.value = 'mounted'
  })
  return () => <p>{state.value}</p>
})`,
}

it.for(['react', 'solid', 'vue'] as const)(
  'a %s component renders what its mount hook set',
  async (targetFramework) => {
    const route = await loadRoute(
      `import { createFileRoute } from '@tanstack/${targetFramework}-router'
${components[targetFramework]}
export const Route = createFileRoute('/')({ component: Page })
`,
      { targetFramework },
    )
    expect(
      await route.run(`return {
  component: await render('component'),
  route: (await renderRoute()).replace(/<!--.*?-->/g, ''),
}`),
    ).toEqual({ component: '<p>mounted</p>', route: '<p>mounted</p>' })
  },
)
