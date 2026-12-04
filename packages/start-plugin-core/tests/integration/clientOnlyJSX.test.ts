/**
 * `<ClientOnly>` in a real page: the server renders the fallback, the page
 * hydrates it without a mismatch and renders the children (the server half:
 * clientOnlyJSX/clientOnlyJSX.test.ts).
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { buildHydrationApp } from './hydrate-pages'
import type { HydrationApp } from './hydrate-pages'

const library = (name: string, components: Record<string, string>) => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({
    name,
    type: 'module',
    exports: './index.js',
  }),
  [`node_modules/${name}/index.js`]: `import { createElement } from 'react'
${Object.entries(components)
  .map(
    ([component, tag]) =>
      `export const ${component} = () => createElement(${JSON.stringify(tag)})`,
  )
  .join('\n')}
`,
})

const fixtures = {
  basic: `import { ClientOnly } from '@tanstack/react-router'
import { Chart } from 'heavy-chart-library'
import { formatData } from '../utils'
export function Page() {
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <Chart data={formatData()} />
      </ClientOnly>
    </div>
  )
}`,
  multiple: `import { ClientOnly } from '@tanstack/react-router'
import { VideoPlayer } from 'video-player-lib'
import { AudioVisualizer } from 'audio-viz-lib'
export function Page() {
  return (
    <div>
      <ClientOnly fallback={<span>Loading video...</span>}>
        <VideoPlayer src="/video.mp4" />
      </ClientOnly>
      <p>Some server content</p>
      <ClientOnly fallback={<span>Loading audio...</span>}>
        <AudioVisualizer frequency={440} />
      </ClientOnly>
    </div>
  )
}`,
  nested: `import { ClientOnly } from '@tanstack/react-router'
import { OuterWidget } from 'outer-lib'
import { InnerWidget } from 'inner-lib'
export function Page() {
  return (
    <div>
      <ClientOnly fallback={<div>Outer loading</div>}>
        <div>
          Outer content
          <OuterWidget />
          <ClientOnly fallback={<span>Inner loading</span>}>
            <InnerWidget />
          </ClientOnly>
        </div>
      </ClientOnly>
    </div>
  )
}`,
  noFallback: `import { ClientOnly } from '@tanstack/react-router'
import { HeavyAnimation } from 'animation-library'
export function Page() {
  return (
    <div>
      <ClientOnly>
        <HeavyAnimation type="fade" />
      </ClientOnly>
    </div>
  )
}`,
  clientFile: `import { ClientOnly } from '@tanstack/react-router'
import { Chart } from '../chart.client'
export function Page() {
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <Chart />
      </ClientOnly>
    </div>
  )
}`,
  renamed: `import { ClientOnly as CO } from '@tanstack/react-router'
import { WindowSize } from '../WindowSize'
export function Page() {
  return (
    <div>
      <CO fallback={<div>Loading...</div>}>
        <WindowSize />
      </CO>
    </div>
  )
}`,
  // A pattern losing every property must not become `({ , })`.
  destructuredProps: `import { ClientOnly } from '@tanstack/react-router'
export function Page({
  label,
  title,
}: {
  label: string
  title: string
}) {
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <span title={title}>{label}</span>
      </ClientOnly>
    </div>
  )
}`,
  destructuredSomeProps: `import { ClientOnly } from '@tanstack/react-router'
export function Page({ heading, label, title, }: { heading: string; label: string; title: string }) {
  return (
    <div>
      <h1>{heading}</h1>
      <ClientOnly fallback={<div>Loading...</div>}>
        <span title={title}>{label}</span>
      </ClientOnly>
    </div>
  )
}`,
  browserHook: `import { ClientOnly } from '@tanstack/react-router'
import { useViewport } from '../browser-hook'
export function Page() {
  const vp = useViewport()
  return <section><p>outside</p><ClientOnly fallback={<p>fallback</p>}><p>{vp}</p></ClientOnly></section>
}`,
  browserHookChain: `import * as React from 'react'
import { ClientOnly } from '@tanstack/react-router'
import { useViewport } from '../browser-hook'
export function Page() {
  const vp = useViewport()
  const label = React.useMemo(() => vp.toUpperCase(), [vp])
  return <section><p>outside</p><ClientOnly fallback={<p>fallback</p>}><p>{label}</p></ClientOnly></section>
}`,
  browserHookClientFile: `import { ClientOnly } from '@tanstack/react-router'
import { useClientViewport } from '../viewport.client'
export function Page() {
  const vp = useClientViewport()
  return <section><p>outside</p><ClientOnly fallback={<p>fallback</p>}><p>{vp}</p></ClientOnly></section>
}`,
}

let app: HydrationApp

const openApp = closeAfterAll()
beforeAll(async () => {
  app = await openApp(() =>
    buildHydrationApp({
      fixtures,
      files: {
        ...library('heavy-chart-library', { Chart: 'chart-el' }),
        ...library('video-player-lib', { VideoPlayer: 'video-el' }),
        ...library('audio-viz-lib', { AudioVisualizer: 'audio-el' }),
        ...library('animation-library', { HeavyAnimation: 'animation-el' }),
        ...library('outer-lib', { OuterWidget: 'outer-el' }),
        ...library('inner-lib', { InnerWidget: 'inner-el' }),
        'src/utils.ts': `export const formatData = () => 'data'\n`,
        'src/WindowSize.tsx': `;(globalThis as Record<string, unknown>).MARK_WINDOW_SIZE_LOADED = true
export const WindowSize = () => <size-el />
`,
        'src/chart.client.tsx': `export const Chart = () => <client-chart-el data-mark="MARK_CLIENT_CHART" />\n`,
        'src/browser-hook.ts': `import { useState } from 'react'
export function useViewport() {
  const [width] = useState(() => (window.innerWidth > 0 ? 'vp-wide' : 'vp-narrow'))
  return width
}
`,
        'src/viewport.client.ts': `import { useState } from 'react'
export function useClientViewport() {
  const [width] = useState(() => (window.innerWidth > 0 ? 'cvp-wide' : 'cvp-narrow'))
  return width
}
`,
      },
    }),
  )
}, 60_000)

describe('<ClientOnly> in a hydrated page', () => {
  test.each([
    {
      name: 'basic',
      server: '<div><div>Loading...</div></div>',
      client: '<div><chart-el></chart-el></div>',
    },
    {
      name: 'multiple',
      server:
        '<div><span>Loading video...</span><p>Some server content</p><span>Loading audio...</span></div>',
      client:
        '<div><video-el></video-el><p>Some server content</p><audio-el></audio-el></div>',
    },
    {
      name: 'nested',
      server: '<div><div>Outer loading</div></div>',
      client:
        '<div><div>Outer content<outer-el></outer-el><inner-el></inner-el></div></div>',
    },
    {
      name: 'noFallback',
      server: '<div></div>',
      client: '<div><animation-el></animation-el></div>',
    },
    {
      name: 'renamed',
      server: '<div><div>Loading...</div></div>',
      client: '<div><size-el></size-el></div>',
    },
    {
      name: 'clientFile',
      server: '<div><div>Loading...</div></div>',
      client:
        '<div><client-chart-el data-mark="MARK_CLIENT_CHART"></client-chart-el></div>',
    },
    {
      name: 'destructuredProps',
      props: { label: 'Account', title: 'Signed in' },
      server: '<div><div>Loading...</div></div>',
      client: '<div><span title="Signed in">Account</span></div>',
    },
    {
      name: 'destructuredSomeProps',
      props: { heading: 'Menu', label: 'Account', title: 'Signed in' },
      server: '<div><h1>Menu</h1><div>Loading...</div></div>',
      client: '<div><h1>Menu</h1><span title="Signed in">Account</span></div>',
    },
    {
      name: 'browserHook',
      server: '<section><p>outside</p><p>fallback</p></section>',
      client: '<section><p>outside</p><p>vp-wide</p></section>',
    },
    {
      name: 'browserHookChain',
      server: '<section><p>outside</p><p>fallback</p></section>',
      client: '<section><p>outside</p><p>VP-WIDE</p></section>',
    },
    {
      name: 'browserHookClientFile',
      server: '<section><p>outside</p><p>fallback</p></section>',
      client: '<section><p>outside</p><p>cvp-wide</p></section>',
    },
  ])(
    '$name: the server renders the fallback and the hydrated page the children',
    async ({ name, props, server, client }) => {
      const page = await app.hydrate(name, props ? { props } : undefined)
      expect(page.serverHtml).toBe(server)
      expect({
        html: page.html,
        recoverableErrors: page.recoverableErrors,
        consoleErrors: page.consoleErrors,
      }).toEqual({ html: client, recoverableErrors: [], consoleErrors: [] })
    },
  )
})

// SPEC J4.11, G16
test('a neutral module only ClientOnly children use is not in the server build', () => {
  expect(app.build.ssr.where('MARK_WINDOW_SIZE_LOADED')).toBe('nowhere')
  expect(app.build.client.where('MARK_WINDOW_SIZE_LOADED')).not.toBe('nowhere')
})
