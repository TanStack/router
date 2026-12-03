import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { createHydrateHost, renderServer, renderSource } from '../render'
import type { HydrateHost } from '../render'

let hosts: HydrateHost
const openHosts = closeAfterAll()
beforeAll(async () => {
  hosts = await openHosts(() => createHydrateHost())
}, 60_000)

// SPEC J4.11, G16: on the server `<ClientOnly>` renders its fallback; children and their imports leave (client:
// integration/clientOnlyJSX.test.ts). Other components named ClientOnly are left alone.
describe('<ClientOnly> children', () => {
  /** Source of each library export, by module. */
  const libraries: Record<string, Record<string, string>> = {
    'heavy-chart-library': { Chart: `() => 'chart'` },
    './utils': { formatData: `() => 'data'` },
    'video-player-lib': { VideoPlayer: `() => 'video'` },
    'audio-viz-lib': { AudioVisualizer: `() => 'audio'` },
    'animation-library': { HeavyAnimation: `() => 'animation'` },
    './WindowSize': { WindowSize: `() => 'size'` },
    'outer-lib': { OuterWidget: `() => 'outer'` },
    'inner-lib': { InnerWidget: `() => 'inner'` },
    './state': { readState: `() => ({ isLoading: false, status: 'idle' })` },
    'some-other-package': { ClientOnly: `(props) => props.children ?? null` },
  }
  /** Packages for bare specifiers, project modules otherwise; `childModules` throw when loaded. */
  const libraryFiles = (childModules: Array<string> = []) =>
    Object.fromEntries(
      Object.entries(libraries).flatMap(([specifier, exports]) => {
        const exported = Object.entries(exports)
          .map(([name, value]) => `export const ${name} = ${value}\n`)
          .join('')
        const source = childModules.includes(specifier)
          ? `throw new Error('client-only module loaded during SSR: ${specifier}')\n${exported}`
          : exported
        if (specifier.startsWith('./')) {
          return [[`${specifier}.ts`, source]]
        }
        return [
          [
            `node_modules/${specifier}/package.json`,
            JSON.stringify({
              name: specifier,
              type: 'module',
              exports: './index.js',
            }),
          ],
          [`node_modules/${specifier}/index.js`, source],
        ]
      }),
    )
  const render = 'h(m.MyComponent)'
  const rendersAsSource = async ({
    code,
    childModules,
    files,
    ssr,
  }: {
    code: string
    childModules?: Array<string>
    /** More project files. */
    files?: Record<string, string>
    ssr: string
  }) => {
    const source = await renderSource(hosts, code, {
      render,
      files: { ...libraryFiles(), ...files },
    })
    const server = await renderServer(hosts, code, {
      render,
      files: { ...libraryFiles(childModules), ...files },
    })
    expect(server.html).toBe(source.html)
    expect(server.html).toBe(ssr)
  }

  test.each([
    {
      name: 'a fallback',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { Chart } from 'heavy-chart-library'
import { formatData } from './utils'
export function MyComponent() {
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <Chart data={formatData()} />
      </ClientOnly>
    </div>
  )
}`,
      childModules: ['./utils', 'heavy-chart-library'],
      ssr: '<div><div>Loading...</div></div>',
    },
    {
      name: 'two boundaries',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { VideoPlayer } from 'video-player-lib'
import { AudioVisualizer } from 'audio-viz-lib'
export function MyComponent() {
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
      childModules: ['audio-viz-lib', 'video-player-lib'],
      ssr: '<div><span>Loading video...</span><p>Some server content</p><span>Loading audio...</span></div>',
    },
    {
      name: 'a nested boundary',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { OuterWidget } from 'outer-lib'
import { InnerWidget } from 'inner-lib'
export function MyComponent() {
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
      childModules: ['inner-lib', 'outer-lib'],
      ssr: '<div><div>Outer loading</div></div>',
    },
    {
      name: 'no fallback',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { HeavyAnimation } from 'animation-library'
export function MyComponent() {
  return (
    <div>
      <ClientOnly>
        <HeavyAnimation type="fade" />
      </ClientOnly>
    </div>
  )
}`,
      childModules: ['animation-library'],
      ssr: '<div></div>',
    },
    {
      name: 'an explicit `children` prop',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { Chart } from 'heavy-chart-library'
export function MyComponent() {
  return <div><ClientOnly fallback={<div>Loading...</div>} children={<Chart />} /></div>
}`,
      childModules: ['heavy-chart-library'],
      ssr: '<div><div>Loading...</div></div>',
    },
    {
      name: 'locals of one pattern only its children read',
      code: `import { ClientOnly } from '@tanstack/react-router'
import { readState } from './state'
export function MyComponent() {
  const { isLoading, status } = readState()
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <b>{isLoading ? 'true' : 'false'}</b>
        <b>{status}</b>
      </ClientOnly>
    </div>
  )
}`,
      ssr: '<div><div>Loading...</div></div>',
    },
    {
      name: 'a renamed import',
      code: `import { ClientOnly as CO } from '@tanstack/react-router'
import { WindowSize } from './WindowSize'
export function MyComponent() {
  return (
    <div>
      <CO fallback={<div>Loading...</div>}>
        <WindowSize />
      </CO>
    </div>
  )
}`,
      childModules: ['./WindowSize'],
      ssr: '<div><div>Loading...</div></div>',
    },
    {
      name: 'a namespace a barrel re-exports',
      code: `import * as UI from './ui'
import { WindowSize } from './WindowSize'
export function MyComponent() {
  return (
    <div>
      <UI.Router.ClientOnly fallback={<div>Loading...</div>}>
        <WindowSize />
      </UI.Router.ClientOnly>
    </div>
  )
}`,
      files: { 'ui.ts': `export * as Router from '@tanstack/react-router'\n` },
      childModules: ['./WindowSize'],
      ssr: '<div><div>Loading...</div></div>',
    },
  ])(
    'a boundary with $name renders its fallback on the server without loading its children',
    rendersAsSource,
  )

  test.each([
    {
      name: 'a ClientOnly of another package',
      code: `import { ClientOnly } from 'some-other-package'
export function MyComponent() {
  return (
    <div>
      <ClientOnly fallback={<div>Loading...</div>}>
        <div>This should remain as-is</div>
      </ClientOnly>
    </div>
  )
}`,
      ssr: '<div><div>This should remain as-is</div></div>',
    },
    {
      name: 'another router component imported as ClientOnly',
      code: `import { CatchBoundary as ClientOnly } from '@tanstack/react-router'
export function MyComponent() {
  return (
    <div>
      <ClientOnly getResetKey={() => 'about'}>Go to About</ClientOnly>
    </div>
  )
}`,
      ssr: '<div>Go to About</div>',
    },
  ])('the server renders the children of $name', rendersAsSource)
})
