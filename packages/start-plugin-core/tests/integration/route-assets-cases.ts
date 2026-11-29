/**
 * The scripts and stylesheets each route's server-rendered page links in a
 * production build of a React Start app, per bundler: what the route renders
 * and nothing only another route or a lazy boundary needs (SPEC J2.22, J5.6,
 * J5.7). What the app shell links on every page is never foreign.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { buildStartShared } from '../build-harness'
import { createStartHost } from '../start-host'
import { rsbuildEntries } from './route-css-cases'
import type { RsbuildConfig } from '@rsbuild/core'
import type { StartBundler } from '../build-harness'

const head = `import { createFileRoute } from '@tanstack/react-router'\n`

const cssModule = (name: string) =>
  `.m { color: rgb(1, 2, 3); }\n.m::after { content: "MARK_CSS_${name}"; }\n`

const exportedComponent = (name: string, counts = false) =>
  `import ${name.toLowerCase()}Css from './${name.toLowerCase()}.module.css'
${counts ? `let ${name.toLowerCase()}Renders = 0\n` : ''}export function ${name}() {
${counts ? `  ${name.toLowerCase()}Renders++\n` : ''}  return <b className={${name.toLowerCase()}Css.m}>MARK_JS_${name.toUpperCase()}</b>
}
`

const exportedNames = ['Card', 'Chip', 'Badge', 'Tile', 'Banner']

const shellFiles: Record<string, string> = {
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import { Banner } from './exported'
export function Sidebar() {
  return <aside>MARK_JS_SIDEBAR</aside>
}
export const Route = createRootRoute({
  component: Root,
  notFoundComponent: () => <p>not found</p>,
})
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <Banner />
        <Hydrate when={interaction()}>
          <Sidebar />
        </Hydrate>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/exported.tsx': `${head}import pageCss from './exported.module.css'
${exportedNames.map((name) => exportedComponent(name, name === 'Badge')).join('')}export const Route = createFileRoute('/exported')({
  component: () => (
    <p className={pageCss.m}>
      MARK_JS_EXPORTED<Card /><Chip /><Badge /><Tile /><Banner />
    </p>
  ),
})
`,
  'src/routes/index.tsx': `${head}import pageCss from './index.module.css'
import { Badge, Card, Chip } from './exported'
export const Route = createFileRoute('/')({
  codeSplitGroupings: [['loader', 'component']],
  loader: () => 'index data',
  component: () => (
    <p className={pageCss.m}>
      MARK_JS_INDEX<Card /><Chip /><Badge />
    </p>
  ),
})
`,
  'src/routes/third.tsx': `${head}import pageCss from './third.module.css'
import { Chip } from './exported'
import { Glyph } from './hyd'
import { Paged } from './paged'
import { Sidebar } from './__root'
export const Route = createFileRoute('/third')({
  component: () => (
    <p className={pageCss.m}>
      MARK_JS_THIRD<Chip /><Glyph /><Paged /><Sidebar />
    </p>
  ),
})
`,
  'src/routes/other.tsx': `${head}import { Suspense, lazy } from 'react'
import pageCss from './other.module.css'
const Widget = lazy(() => import('../widget'))
export const Route = createFileRoute('/other')({
  component: () => (
    <p className={pageCss.m}>
      MARK_JS_OTHER
      <Suspense>
        <Widget />
      </Suspense>
    </p>
  ),
})
`,
  'src/widget.tsx': `import { Tile } from './routes/exported'
import widgetCss from './widget.module.css'
export default function Widget() {
  return <i className={widgetCss.m}>MARK_JS_WIDGET<Tile /></i>
}
`,
  'src/routes/plain.tsx': `${head}import pageCss from './plain.module.css'
export const Route = createFileRoute('/plain')({
  component: () => <p className={pageCss.m}>MARK_JS_PLAIN</p>,
})
`,
  'src/routes/shared.tsx': `${head}import helperCss from './sharedhelper.module.css'
function helper() {
  return <u className={helperCss.m}>MARK_JS_SHAREDHELPER</u>
}
export const Route = createFileRoute('/shared')({
  component: () => <p>MARK_JS_SHAREDPAGE{helper()}</p>,
  errorComponent: () => <p>MARK_JS_SHAREDERROR{helper()}</p>,
})
`,
  'src/routes/hyd.tsx': `${head}import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import boundaryCss from './boundary.module.css'
import gemCss from './gem.module.css'
import glyphCss from './glyph.module.css'
let gemRenders = 0
export function Gem() {
  gemRenders++
  return <b className={gemCss.m}>MARK_JS_GEM</b>
}
export function Glyph() {
  return <b className={glyphCss.m}>MARK_JS_GLYPH</b>
}
function helper(label: string) {
  return <u className={boundaryCss.m}>MARK_JS_BOUNDARY {label}</u>
}
export const Route = createFileRoute('/hyd')({
  component: () => (
    <section>
      MARK_JS_HYD
      <Hydrate when={interaction()}>
        <b>{helper('a')}<Gem /></b>
      </Hydrate>
      <Hydrate when={interaction()}>
        <i>{helper('b')}<Glyph /></i>
      </Hydrate>
    </section>
  ),
})
`,
  'src/routes/nest.tsx': `${head}import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import innerCss from './nestinner.module.css'
function Card() {
  return (
    <Hydrate when={interaction()}>
      <u className={innerCss.m}>MARK_JS_NESTINNER</u>
    </Hydrate>
  )
}
export const Route = createFileRoute('/nest')({
  component: () => (
    <section>
      MARK_JS_NEST
      <Hydrate when={interaction()}>
        <Card />
      </Hydrate>
      <Hydrate when={interaction()}>
        <Card />
      </Hydrate>
    </section>
  ),
})
`,
  'src/routes/paged.tsx': `${head}import pagedCss from './paged.module.css'
export function Paged() {
  return <p className={pagedCss.m}>MARK_JS_PAGED</p>
}
export const Route = createFileRoute('/paged')({ component: Paged })
`,
  'src/routes/twice.tsx': `${head}import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import childCss from './twicechild.module.css'
function Page() {
  return (
    <section>
      MARK_JS_TWICE
      <Hydrate when={interaction()}>
        <u className={childCss.m}>MARK_JS_TWICECHILD</u>
      </Hydrate>
    </section>
  )
}
export const Route = createFileRoute('/twice')({
  component: Page,
  errorComponent: Page,
})
`,
  'src/routes/posts.tsx': `${head}import { Outlet } from '@tanstack/react-router'
import postsCss from './posts.module.css'
import cardCss from './postcard.module.css'
export function PostCard() {
  return <b className={cardCss.m}>MARK_JS_POSTCARD</b>
}
export const Route = createFileRoute('/posts')({
  component: () => (
    <div className={postsCss.m}>
      MARK_JS_POSTS<PostCard />
      <Outlet />
    </div>
  ),
})
`,
  'src/routes/posts.$id.tsx': `${head}import pageCss from './postid.module.css'
import { PostCard } from './posts'
export const Route = createFileRoute('/posts/$id')({
  component: () => <p className={pageCss.m}>MARK_JS_POSTID<PostCard /></p>,
})
`,
  'src/routes/posts.new.tsx': `${head}import pageCss from './postnew.module.css'
export const Route = createFileRoute('/posts/new')({
  component: () => <p className={pageCss.m}>MARK_JS_POSTNEW</p>,
})
`,
  ...Object.fromEntries(
    [
      ...exportedNames,
      'Exported',
      'Index',
      'Third',
      'Other',
      'Plain',
      'SharedHelper',
      'Boundary',
      'Gem',
      'Glyph',
      'Paged',
      'TwiceChild',
      'NestInner',
      'Posts',
      'PostCard',
      'PostId',
      'PostNew',
    ].map((name) => [
      `src/routes/${name.toLowerCase()}.module.css`,
      cssModule(name.toUpperCase()),
    ]),
  ),
  'src/widget.module.css': cssModule('WIDGET'),
}

interface Assets {
  js: Array<string>
  css: Array<string>
}

type RouteAssets = Record<string, { needs: Assets; may?: Partial<Assets> }>

const shellRoutes: RouteAssets = {
  '/exported': {
    needs: {
      js: ['EXPORTED', 'CARD', 'CHIP', 'BADGE', 'TILE', 'BANNER'],
      css: ['EXPORTED', 'CARD', 'CHIP', 'BADGE', 'TILE', 'BANNER'],
    },
  },
  '/': {
    needs: {
      js: ['INDEX', 'CARD', 'CHIP', 'BADGE', 'BANNER'],
      css: ['INDEX', 'CARD', 'CHIP', 'BADGE', 'BANNER'],
    },
  },
  '/third': {
    needs: {
      js: ['THIRD', 'CHIP', 'GLYPH', 'PAGED', 'SIDEBAR', 'BANNER'],
      css: ['THIRD', 'CHIP', 'GLYPH', 'PAGED', 'BANNER'],
    },
  },
  '/other': {
    needs: { js: ['OTHER', 'BANNER'], css: ['OTHER', 'BANNER'] },
    may: { js: ['WIDGET', 'TILE'], css: ['WIDGET', 'TILE'] },
  },
  '/plain': {
    needs: { js: ['PLAIN', 'BANNER'], css: ['PLAIN', 'BANNER'] },
  },
  '/shared': {
    needs: {
      js: ['SHAREDPAGE', 'SHAREDHELPER', 'BANNER'],
      css: ['SHAREDHELPER', 'BANNER'],
    },
    may: { js: ['SHAREDERROR'] },
  },
  '/hyd': {
    needs: {
      js: ['HYD', 'BANNER'],
      css: ['BOUNDARY', 'GEM', 'GLYPH', 'BANNER'],
    },
  },
  '/paged': {
    needs: { js: ['PAGED', 'BANNER'], css: ['PAGED', 'BANNER'] },
  },
  '/nest': {
    needs: { js: ['NEST', 'BANNER'], css: ['NESTINNER', 'BANNER'] },
  },
  '/twice': {
    needs: { js: ['TWICE', 'BANNER'], css: ['TWICECHILD', 'BANNER'] },
  },
  '/posts/1': {
    needs: {
      js: ['POSTS', 'POSTCARD', 'POSTID', 'BANNER'],
      css: ['POSTS', 'POSTCARD', 'POSTID', 'BANNER'],
    },
  },
  '/posts/new': {
    needs: {
      js: ['POSTS', 'POSTCARD', 'POSTNEW', 'BANNER'],
      css: ['POSTS', 'POSTCARD', 'POSTNEW', 'BANNER'],
    },
  },
}

/**
 * SPEC J2.8: code only a route's split options or a lazy boundary import, which
 * the app shell never links (not `Gem`, which stays in its route file).
 */
const shellRouteOnly = [
  'EXPORTED',
  'INDEX',
  'THIRD',
  'OTHER',
  'WIDGET',
  'PLAIN',
  'SHAREDPAGE',
  'SHAREDERROR',
  'HYD',
  'BOUNDARY',
  'TWICE',
  'TWICECHILD',
  'NEST',
  'NESTINNER',
  'POSTS',
  'POSTID',
  'POSTNEW',
]

interface AssetsApp {
  files: Record<string, string>
  routes: RouteAssets
  routeOnly: Array<string>
}

const shellApp: AssetsApp = {
  files: shellFiles,
  routes: shellRoutes,
  routeOnly: shellRouteOnly,
}

const lazyBoundaryRoute = (
  path: string,
  name: string,
  imports: string,
  body: string,
) => `${head}import { Hydrate } from '@tanstack/react-start'
${imports}export const Route = createFileRoute('/${path}')({
  component: () => (
    <section>
      MARK_JS_${name}
      ${body}
    </section>
  ),
})
`

const lazyBoundariesApp: AssetsApp = {
  files: {
    'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: Root,
  notFoundComponent: () => <p>not found</p>,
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
    'src/routes/index.tsx': `${head}export const Route = createFileRoute('/')({
  component: () => <p>MARK_JS_INDEX</p>,
})
`,
    'src/routes/css.tsx': lazyBoundaryRoute(
      'css',
      'CSS',
      `import { never, visible } from '@tanstack/react-start/hydration'
import pageCss from './csspage.module.css'
import deferredCss from './cssdeferred.module.css'
import nestedCss from './cssnested.module.css'
`,
      `<b className={pageCss.m}>page</b>
      <Hydrate when={visible()}>
        <u className={deferredCss.m}>MARK_JS_CSSDEFERRED</u>
      </Hydrate>
      <Hydrate when={visible()}>
        <Hydrate when={never()}>
          <u className={nestedCss.m}>MARK_JS_CSSNESTED</u>
        </Hydrate>
      </Hydrate>`,
    ),
    'src/routes/imported.tsx': lazyBoundaryRoute(
      'imported',
      'IMPORTED',
      `import { interaction } from '@tanstack/react-start/hydration'
`,
      `<Hydrate when={interaction()}>
        <u>MARK_JS_IMPORTEDCHILD</u>
      </Hydrate>`,
    ),
    'src/routes/media.tsx': lazyBoundaryRoute(
      'media',
      'MEDIA',
      `import { media } from '@tanstack/react-start/hydration'
`,
      `<Hydrate when={media('(min-width: 1px)')}>
        <u>MARK_JS_MEDIACHILD</u>
      </Hydrate>`,
    ),
    'src/routes/widget-a.tsx': `${head}import { HydratedWidget } from '../hydrated-widget'
export const Route = createFileRoute('/widget-a')({
  component: () => <p>MARK_JS_WIDGETA<HydratedWidget /></p>,
})
`,
    'src/routes/widget-b.tsx': `${head}import { HydratedWidget } from '../hydrated-widget'
export const Route = createFileRoute('/widget-b')({
  component: () => <p>MARK_JS_WIDGETB<HydratedWidget /></p>,
})
`,
    'src/hydrated-widget.tsx': `import { Hydrate } from '@tanstack/react-start'
import { interaction } from '@tanstack/react-start/hydration'
import widgetCss from './widgetchild.module.css'
export function HydratedWidget() {
  return (
    <Hydrate when={interaction()}>
      <u className={widgetCss.m}>MARK_JS_WIDGETCHILD</u>
    </Hydrate>
  )
}
`,
    'src/widgetchild.module.css': cssModule('WIDGETCHILD'),
    ...Object.fromEntries(
      ['CssPage', 'CssDeferred', 'CssNested'].map((name) => [
        `src/routes/${name.toLowerCase()}.module.css`,
        cssModule(name.toUpperCase()),
      ]),
    ),
  },
  routes: {
    '/css': {
      needs: { js: ['CSS'], css: ['CSSPAGE', 'CSSDEFERRED', 'CSSNESTED'] },
    },
    '/imported': { needs: { js: ['IMPORTED'], css: [] } },
    '/media': { needs: { js: ['MEDIA'], css: [] } },
    '/widget-a': { needs: { js: ['WIDGETA'], css: ['WIDGETCHILD'] } },
    '/widget-b': { needs: { js: ['WIDGETB'], css: ['WIDGETCHILD'] } },
  },
  routeOnly: [
    'INDEX',
    'CSS',
    'CSSPAGE',
    'CSSDEFERRED',
    'CSSNESTED',
    'IMPORTED',
    'IMPORTEDCHILD',
    'MEDIA',
    'MEDIACHILD',
    'WIDGETA',
    'WIDGETB',
    'WIDGETCHILD',
  ],
}

async function linkedMarkers(url: string, pathname: string): Promise<Assets> {
  const response = await fetch(new URL(pathname, url))
  const html = await response.text()
  const hrefs = new Set<string>()
  for (const [, tag, attributes] of html.matchAll(
    /<(link|script)\b([^>]*)>/g,
  )) {
    const rel = /\brel="([^"]*)"/.exec(attributes!)?.[1]
    if (tag === 'link' && rel !== 'stylesheet' && rel !== 'modulepreload') {
      continue
    }
    const href = /\b(?:href|src)="([^"]+)"/.exec(attributes!)?.[1]
    if (href !== undefined) {
      hrefs.add(href.replaceAll('&amp;', '&'))
    }
  }
  const js = new Set<string>()
  const css = new Set<string>()
  for (const href of hrefs) {
    const text = await (await fetch(new URL(href, url))).text()
    for (const [, kind, name] of text.matchAll(/MARK_(JS|CSS)_([A-Z]+)/g)) {
      ;(kind === 'JS' ? js : css).add(name!)
    }
  }
  return { js: [...js].sort(), css: [...css].sort() }
}

const bundlerName = { vite: 'Vite', rsbuild: 'Rsbuild' } as const

export function routeAssetsSuite(
  bundler: StartBundler,
  options: {
    app?: 'shell' | 'lazy boundaries'
    sideEffects?: false
    rsbuildConfig?: RsbuildConfig
    label?: string
  } = {},
) {
  const { sideEffects, rsbuildConfig } = options
  const { files, routes, routeOnly } =
    options.app === 'lazy boundaries' ? lazyBoundariesApp : shellApp
  const name = [
    `${bundlerName[bundler]} build`,
    ...(options.app === 'lazy boundaries'
      ? ['of an app with boundaries in lazy routes only']
      : []),
    ...(sideEffects === false ? ['with "sideEffects": false'] : []),
    ...(options.label ? [options.label] : []),
  ].join(' ')
  describe(name, () => {
    let url: string
    let shell: Assets
    const opening = closeAfterAll()
    beforeAll(async () => {
      const built = await opening(async () =>
        bundler === 'vite'
          ? createStartHost({
              serve: false,
              files: {
                ...files,
                ...(sideEffects === false && {
                  'package.json': JSON.stringify({
                    name: 'app',
                    private: true,
                    type: 'module',
                    sideEffects: false,
                  }),
                }),
              },
            })
          : buildStartShared({
              bundler,
              sideEffects,
              rsbuildConfig,
              files: { ...rsbuildEntries, ...files },
            }),
      )
      url = (await built.preview()).url
      shell = await linkedMarkers(url, '/no-such-route')
    }, 60_000)

    test('the page of an unknown path links no code or CSS only a route or a boundary needs', () => {
      expect({
        js: shell.js.filter((name) => routeOnly.includes(name)),
        css: shell.css.filter((name) => routeOnly.includes(name)),
      }).toEqual({ js: [], css: [] })
    })

    for (const [pathname, { needs, may }] of Object.entries(routes)) {
      test(`the page of ${pathname} links what the route renders and nothing another route or a lazy boundary needs`, async () => {
        const linked = await linkedMarkers(url, pathname)
        const missing: Assets = { js: [], css: [] }
        const foreign: Assets = { js: [], css: [] }
        for (const kind of ['js', 'css'] as const) {
          const allowed = new Set([
            ...needs[kind],
            ...(may?.[kind] ?? []),
            ...shell[kind],
          ])
          missing[kind] = needs[kind].filter(
            (name) => !linked[kind].includes(name),
          )
          foreign[kind] = linked[kind].filter((name) => !allowed.has(name))
        }
        expect({ missing, foreign }).toEqual({
          missing: { js: [], css: [] },
          foreign: { js: [], css: [] },
        })
      })
    }
  })
}
