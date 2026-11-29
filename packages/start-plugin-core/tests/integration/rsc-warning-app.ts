/**
 * A React Start app with RSC enabled on a Vite or Rsbuild dev server,
 * configured through public entry points only, with the packages an RSC app
 * installs linked into its `node_modules`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { pluginReact } from '@rsbuild/plugin-react'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import {
  rscDependency,
  rscPluginFactory,
  startPluginFactory,
  startRsbuildPluginFactory,
} from '../start-plugins'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'

const appsDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

export const rscAppFiles = {
  'src/router.tsx': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export function getRouter() {
  return createRouter({ routeTree })
}
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <Scripts />
      </body>
    </html>
  )
}
`,
}

const appLinks = () => ({
  ...workspacePackageLinks([
    '@tanstack/react-start',
    '@tanstack/react-start-rsc',
  ]),
  'node_modules/@vitejs/plugin-rsc': rscDependency('@vitejs/plugin-rsc'),
  'node_modules/react-server-dom-rspack': rscDependency(
    'react-server-dom-rspack',
  ),
})

export function startViteRscApp(
  files: Record<string, string>,
): Promise<DevServer> {
  return closeAtEnd(async () => {
    const start = await startPluginFactory('react')
    const rsc = await rscPluginFactory()
    return createDevServer({
      dir: appsDir,
      prefix: '.start-rsc-warnings-vite-',
      listen: true,
      files: { ...rscAppFiles, ...files },
      symlinks: appLinks(),
      config: { appType: 'custom' },
      plugins: [start({ rsc: { enabled: true } }), rsc(), react()],
    })
  })
}

export function startRsbuildRscApp(
  files: Record<string, string>,
  options: RsbuildRscAppOptions = {},
): Promise<RsbuildDevServer> {
  return closeAtEnd(() => openRsbuildRscApp(files, options))
}

export function startRsbuildRscAppShared(
  files: Record<string, string>,
  options: RsbuildRscAppOptions = {},
): Promise<RsbuildDevServer> {
  return openRsbuildRscApp(files, options)
}

interface RsbuildRscAppOptions {
  tools?: Record<string, unknown>
  dev?: RsbuildConfig['dev']
  environments?: RsbuildConfig['environments']
  plugins?: Array<RsbuildPlugin>
  react?: RsbuildPlugin
}

async function openRsbuildRscApp(
  files: Record<string, string>,
  options: RsbuildRscAppOptions,
): Promise<RsbuildDevServer> {
  const start = await startRsbuildPluginFactory('react')
  const cwd = process.cwd()
  try {
    return await createRsbuildDevServer({
      dir: appsDir,
      prefix: '.start-rsc-warnings-rsbuild-',
      browser: true,
      entry: 'src/router.tsx',
      files: { ...rscAppFiles, ...files },
      symlinks: appLinks(),
      config: {
        tools: {
          htmlPlugin: false,
          ...options.tools,
        },
        ...(options.dev && { dev: options.dev }),
        ...(options.environments && { environments: options.environments }),
      },
      plugins: [
        options.react ?? pluginReact(),
        {
          name: 'rsc-warning-app:working-directory',
          setup(api) {
            process.chdir(api.context.rootPath)
          },
        },
        start({ rsc: { enabled: true } }),
        ...(options.plugins ?? []),
      ],
    })
  } finally {
    process.chdir(cwd)
  }
}
