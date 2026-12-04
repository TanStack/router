/**
 * A React app on a real Vite dev server with the router plugins the test
 * configures (several plugins, environment-scoped splitters, whole apps).
 */
import react from '@vitejs/plugin-react'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import type {
  PluginHost,
  PluginHostApp,
} from '@tanstack/compiler-test-utils/plugin-host'
import type { PluginOption } from 'vite'

const prebundled = [
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@tanstack/react-router',
]

/** An app module whose `render(component, props)` returns the HTML (after `preload()`). */
export const renderProbe = '/render-probe.ts'

const renderProbeSource = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
export async function render(component: any, props: Record<string, unknown> = {}) {
  await component?.preload?.()
  const el = document.createElement('div')
  document.body.append(el)
  const errors: Array<unknown> = []
  const root = createRoot(el, { onUncaughtError: (error) => errors.push(error) })
  flushSync(() => root.render(createElement(component, props)))
  const html = el.innerHTML
  root.unmount()
  el.remove()
  if (errors.length > 0) throw errors[0]
  return html
}
`

/** The dev server on `files` with `plugins(app)`, then plugin-react; closes when the test ends. */
export function createReactDevPage(options: {
  files: Record<string, string>
  plugins: (app: PluginHostApp) => Array<PluginOption>
}): Promise<PluginHost> {
  return closeAtEnd(() =>
    createPluginHost({
      dir: import.meta.dirname,
      prefix: '.dev-page-',
      files: { ...options.files, [renderProbe.slice(1)]: renderProbeSource },
      client: true,
      config: { optimizeDeps: { noDiscovery: true, include: prebundled } },
      plugins: (app) => [...options.plugins(app), react()],
    }),
  )
}
