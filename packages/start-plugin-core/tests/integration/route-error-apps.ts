/**
 * The apps of the route error recovery tests: Start on Vite dev with each
 * framework's plugin and a root route that renders the document.
 */
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import react from '@vitejs/plugin-react'
import solid from 'vite-plugin-solid'
import { routerFile } from '../request-probe'
import { solidApp } from './hydrate-dev-edits'
import { startEntryFiles } from './start-compose-app'
import type { StartDevServerOptions } from '../dev-server'

export type Framework = 'react' | 'solid' | 'vue'

export const index = (
  framework: Framework,
  text: string,
  throwInBrowser: boolean,
  errorComponent = false,
) => {
  const options = errorComponent
    ? `{ component: Home, errorComponent: () => <p data-probe="error">route-error</p> }`
    : `{ component: Home }`
  const body = `${throwInBrowser ? `if (typeof window !== 'undefined') throw new Error('home-throws-in-browser')\n  ` : ''}return <p data-probe="home">${text}</p>`
  return framework === 'vue'
    ? `import { defineComponent } from 'vue'
import { createFileRoute } from '@tanstack/vue-router'
const Home = defineComponent({
  setup: () => () => {
    ${body}
  },
})
export const Route = createFileRoute('/')(${options})
`
    : `import { createFileRoute } from '@tanstack/${framework}-router'
export const Route = createFileRoute('/')(${options})
function Home() {
  ${body}
}
`
}

export const apps: Record<
  Framework,
  Pick<StartDevServerOptions, 'framework' | 'plugins' | 'files'>
> = {
  react: {
    framework: 'react',
    plugins: [react()],
    files: {
      ...startEntryFiles,
      'src/router.ts': routerFile('@tanstack/react-router'),
      'src/routes/__root.tsx': `import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
export const Route = createRootRoute({ shellComponent: Shell })
function Shell({ children }: { children: ReactNode }) {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
`,
    },
  },
  solid: {
    framework: 'solid',
    plugins: [solid({ ssr: true })],
    files: {
      'harness/client-entry.ts': solidApp['harness/client-entry.ts'],
      'harness/server-entry.ts': `export { default } from '@tanstack/solid-start/server-entry'\n`,
      'src/router.ts': routerFile('@tanstack/solid-router'),
      'src/routes/__root.tsx': `import { HeadContent, Scripts, createRootRoute } from '@tanstack/solid-router'
import { HydrationScript } from 'solid-js/web'
import type { JSX } from 'solid-js'
export const Route = createRootRoute({ shellComponent: Shell })
function Shell(props: { children: JSX.Element }) {
  return (
    <html>
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body>
        {props.children}
        <Scripts />
      </body>
    </html>
  )
}
`,
    },
  },
  vue: {
    framework: 'vue',
    plugins: [vue(), vueJsx()],
    files: {
      'harness/client-entry.ts': `import { createSSRApp } from 'vue'
import { StartClient, hydrateStart } from '@tanstack/vue-start/client'
hydrateStart().then((router) => {
  createSSRApp(StartClient, { router }).mount('#__app')
})
`,
      'harness/server-entry.ts': `export { default } from '@tanstack/vue-start/server-entry'\n`,
      'src/router.ts': routerFile('@tanstack/vue-router'),
      'src/routes/__root.tsx': `import { defineComponent } from 'vue'
import { Body, HeadContent, Html, Scripts, createRootRoute } from '@tanstack/vue-router'
const Shell = defineComponent({
  setup(_, { slots }) {
    return () => (
      <Html>
        <head>
          <HeadContent />
        </head>
        <Body>
          {slots.default?.()}
          <Scripts />
        </Body>
      </Html>
    )
  },
})
export const Route = createRootRoute({ shellComponent: Shell })
`,
    },
  },
}

export const rootRendersDocument: Record<Framework, string> = {
  react: `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: Root,
  errorComponent: () => <p data-probe="root-error">root-error</p>,
})
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
`,
  solid: `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/solid-router'
import { HydrationScript } from 'solid-js/web'
export const Route = createRootRoute({
  component: Root,
  errorComponent: () => <p data-probe="root-error">root-error</p>,
})
function Root() {
  return (
    <html>
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
`,
  vue: `import { defineComponent } from 'vue'
import { Body, HeadContent, Html, Outlet, Scripts, createRootRoute } from '@tanstack/vue-router'
const Root = defineComponent({
  setup() {
    return () => (
      <Html>
        <head>
          <HeadContent />
        </head>
        <Body>
          <Outlet />
          <Scripts />
        </Body>
      </Html>
    )
  },
})
export const Route = createRootRoute({
  component: Root,
  errorComponent: () => <p data-probe="root-error">root-error</p>,
})
`,
}
