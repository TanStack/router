import { createRequire } from 'node:module'
import { expect, vi } from 'vitest'
import { ssrBench } from '../../../bench'
import { getRouter } from './src/router'
import type * as EarlyHints from '../../../../../packages/start-server-core/dist/esm/early-hints.js'

// Vitest runs Vite in serve mode. Use the production collector in this worker.
vi.stubEnv('TSS_DEV_SERVER', 'false')
const { createEarlyHintsCollector }: typeof EarlyHints = createRequire(
  import.meta.url,
)('../../../../../packages/start-server-core/dist/esm/early-hints.js')

const [matchedRoutes] = getRouter().getMatchedRoutes('/a/team/project')
const manifest = {
  inlineCss: { styles: { '/critical.css': 'body{margin:0}' } },
  routes: {
    __root__: {
      preloads: ['/app.js', '/shared.js'],
      css: ['/critical.css', '/app.css'],
    },
    '/a/$x': {
      preloads: [
        '/shared.js',
        {
          href: 'https://cdn.example.com/team.js',
          crossOrigin: 'anonymous' as const,
        },
      ],
      css: [
        {
          href: 'https://cdn.example.com/team.css',
          crossOrigin: 'use-credentials' as const,
        },
      ],
    },
    '/a/$x/$y': {
      preloads: ['/project.js'],
      css: ['/project.css'],
    },
  },
}

export let lastEvent: EarlyHints.EarlyHintsEvent | undefined
function onEarlyHints(event: EarlyHints.EarlyHintsEvent) {
  lastEvent = event
}

function collect() {
  createEarlyHintsCollector({ onEarlyHints })!.collectStatic({
    manifest,
    matchedRoutes,
  })
}

collect()
expect(lastEvent).toMatchObject({
  phase: 'static',
  links: [
    '</app.js>; rel=modulepreload; as=script; fetchpriority=low',
    '</shared.js>; rel=modulepreload; as=script; fetchpriority=low',
    '</app.css>; rel=preload; as=style',
    '<https://cdn.example.com/team.js>; rel=modulepreload; as=script; crossorigin=anonymous; fetchpriority=low',
    '<https://cdn.example.com/team.css>; rel=preload; as=style; crossorigin=use-credentials',
    '</project.js>; rel=modulepreload; as=script; fetchpriority=low',
    '</project.css>; rel=preload; as=style',
  ],
})

ssrBench('ssr assets static early hints (react)', async () => {
  for (let i = 0; i < 32; i++) {
    collect()
  }
})
