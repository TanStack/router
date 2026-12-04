/**
 * Route modules compiled for the dev server evaluate and render where a webpack or Rspack server build with hot
 * module replacement runs them (SPEC J3.8): webpack's hot API present and no `window`. Initial evaluation only.
 */
import { describe, expect, it } from 'vitest'
import { build, routeApp } from '../build-harness'

const posts = `function PostsComponent() {
  return <div>posts data</div>
}`

const environment = `export const environment = {
  hot: typeof (import.meta as any).hot,
  webpackHot: typeof import.meta.webpackHot,
  window: typeof window,
}
`

const serverEntry = (route: string) => `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { Route } from './routes/${route}'
import { environment } from './environment'
export async function check() {
  const component = (Route.options as any).component
  await component.preload?.()
  return {
    data: await (Route.options as any).loader(),
    html: renderToString(createElement(component)),
    environment,
  }
}
`

const routes = [
  {
    name: 'a split route',
    files: routeApp(
      `import { createFileRoute } from '@tanstack/react-router'
${posts}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: PostsComponent,
})`,
      { files: { 'entry.ts': serverEntry('index') } },
    ),
    html: '<div>posts data</div>',
  },
  {
    name: 'a root route',
    files: routeApp(
      `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({})
`,
      {
        files: {
          'routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  loader: () => 'data',
  component: () => <div>root</div>,
})`,
          'entry.ts': serverEntry('__root'),
        },
      },
    ),
    html: '<div>root</div>',
  },
]

/** The compiler's own `HotModuleReplacementPlugin` (another webpack copy's fails the build). */
function addHotModuleReplacement(options: Record<string, unknown>) {
  ;(options.plugins as Array<unknown>).push({
    apply(compiler: any) {
      new compiler.webpack.HotModuleReplacementPlugin().apply(compiler)
    },
  })
}

describe.each(routes)('$name', ({ files, html }) => {
  it.each(['webpack', 'rspack'] as const)(
    'renders and loads in a %s server build with hot module replacement (webpack hot API, no window)',
    async (bundler) => {
      const app = await build({
        bundler,
        env: 'ssr',
        mode: 'development',
        minify: false,
        files: { ...files, 'environment.ts': environment },
        pluginOptions: {
          codeSplittingOptions: { addHmr: true },
        },
        configure: addHotModuleReplacement,
      })
      try {
        expect((await app.run('return await entry.check()')).result).toEqual({
          data: 'data',
          html,
          environment: {
            hot: 'undefined',
            webpackHot: 'object',
            window: 'undefined',
          },
        })
      } finally {
        await app.dispose()
      }
    },
  )
})
