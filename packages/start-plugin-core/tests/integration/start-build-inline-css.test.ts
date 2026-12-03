/**
 * `server.build.inlineCss` in a Vite build: the server's manifest holds the
 * text of a route's stylesheet, whatever file name the client output gives
 * it.
 */
import { expect, test } from 'vitest'
import { buildStart } from '../build-start'
import { documentRootFile, routerFile } from '../request-probe'

test.for([
  { assetFileNames: 'assets/[name]-[hash][extname]', cssCodeSplit: true },
  { assetFileNames: 'assets/[hash].style', cssCodeSplit: true },
  // one stylesheet, which no chunk lists
  { assetFileNames: 'assets/[name]-[hash][extname]', cssCodeSplit: false },
])(
  'the server holds the text of a route stylesheet (assetFileNames: $assetFileNames, cssCodeSplit: $cssCodeSplit)',
  async ({ assetFileNames, cssCodeSplit }) => {
    const build = await buildStart({
      files: {
        'src/router.tsx': routerFile('@tanstack/react-router'),
        'src/routes/__root.tsx': documentRootFile,
        'src/page.css': `.page { color: rgb(1, 2, 3); }\n`,
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import '../page.css'
export const Route = createFileRoute('/')({
  component: () => <main className="page">MARK_PAGE</main>,
})
`,
        'src/entry.ts': `export {}\n`,
        'tsconfig.json': JSON.stringify({
          compilerOptions: { jsx: 'react-jsx' },
        }),
      },
      entry: 'src/entry.ts',
      start: { server: { build: { inlineCss: { enabled: true } } } },
      viteConfig: {
        environments: {
          client: {
            build: {
              cssCodeSplit,
              rolldownOptions: { output: { assetFileNames } },
            },
          },
        },
      },
    })
    const { eager, lazy } = build.ssr.locate(/\.page\s*\{\s*color:/)
    expect([...eager, ...lazy]).not.toEqual([])
  },
)
