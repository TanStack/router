/**
 * Route HMR of a route whose component lives in a file of its own (a Vue SFC piece or a lazy route file): an edit
 * of the route file keeps showing it (SPEC J3.1), and an option the edit removes is gone (J3.3). main: the page
 * went blank until a reload (Vue).
 */
import { describe } from 'vitest'
import { it } from '../test'
import type { TargetFramework } from '../route-app'

const inPlace = { reloaded: false, errors: [] }

/** The route's component in a file of its own, showing its loader data (`none` without a loader). */
const pieces: Record<TargetFramework, [file: string, text: string]> = {
  vue: [
    'routes/index.component.vue',
    `<script setup lang="ts">
import { useLoaderData } from '@tanstack/vue-router'
const data = useLoaderData({ from: '/' })
</script>
<template><p>Piece {{ data ?? 'none' }}</p></template>
`,
  ],
  react: [
    'routes/index.lazy.tsx',
    `import { createLazyFileRoute, useLoaderData } from '@tanstack/react-router'
export const Route = createLazyFileRoute('/')({ component: Piece })
function Piece() {
  const data = useLoaderData({ from: '/' })
  return <p>Piece {data ?? 'none'}</p>
}
`,
  ],
  solid: [
    'routes/index.lazy.tsx',
    `import { createLazyFileRoute, useLoaderData } from '@tanstack/solid-router'
export const Route = createLazyFileRoute('/')({ component: Piece })
function Piece() {
  const data = useLoaderData({ from: '/' })
  return <p>Piece {data() ?? 'none'}</p>
}
`,
  ],
}

const route = (target: TargetFramework, data?: string, staticData = false) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
${data ? `  loader: () => '${data}',\n` : ''}${staticData ? `  staticData: { first: true },\n` : ''}})
`

const liveOptionKeys = `Object.keys(window.__APP_ROUTER__.routesById['/'].options).filter((key) => key === 'loader' || key === 'staticData')`

describe.each([
  { bundler: 'vite', target: 'vue' },
  { bundler: 'rsbuild', target: 'vue' },
  { bundler: 'vite', target: 'react' },
  { bundler: 'rsbuild', target: 'solid' },
] as const)('$bundler: a $target app', ({ bundler, target }) => {
  it('keeps the component of its own file across route file edits, and an option the edit removes is gone', async ({
    expect,
    openRouteHmrPage,
  }) => {
    const [pieceFile, piece] = pieces[target]
    const app = await openRouteHmrPage({
      bundler,
      target,
      files: {
        'routes/index.ts': route(target, undefined, true),
        [pieceFile]: piece,
      },
      ready: 'Piece none',
    })
    expect(await app.evaluate(liveOptionKeys)).toEqual(['staticData'])
    // a loader added, `staticData` (of the first evaluation) removed
    expect(
      await app.edit({ 'routes/index.ts': route(target, 'two') }, 'Piece two'),
    ).toEqual(inPlace)
    expect(await app.evaluate(liveOptionKeys)).toEqual(['loader'])
    expect(
      await app.edit(
        { 'routes/index.ts': route(target, 'three') },
        'Piece three',
      ),
    ).toEqual(inPlace)
    // the loader removed (only later evaluations had it)
    expect(
      await app.edit({ 'routes/index.ts': route(target) }, 'Piece none'),
    ).toEqual(inPlace)
    expect(await app.evaluate(liveOptionKeys)).toEqual([])
    expect(await app.page.text('#app')).toBe('Piece none')
    expect(app.loads()).toBe(1)
  })
})
