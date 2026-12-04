/**
 * A Vite library build (`build.lib`) with external dependencies builds: the
 * plugin's end-of-build report skips imports that are not chunks.
 */
import { expect, test } from 'vitest'
import { build, head, rootRoute } from '../build-harness'

const external = ['react', 'react/jsx-runtime', '@tanstack/react-router']

test('a library build whose chunks import external packages builds', async () => {
  const { tanstackRouter } = await import('../../src/vite')
  const app = await build({
    bundler: 'vite',
    env: 'client',
    files: {
      'routes/__root.tsx': rootRoute,
      'routes/index.tsx': `${head}function Page() {
  return <p>MARK_COMPONENT</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
      'entry.ts': `export { Route } from './routes/index'\n`,
    },
    routerPlugins: (config) => [
      tanstackRouter(config),
      {
        name: 'test:library-externals',
        config: () => ({ build: { rollupOptions: { external } } }),
      },
    ],
  })
  expect(app.entry.code).toMatch(/\bfrom\s*["']@tanstack\/react-router["']/)
  expect(app.lazy.length).toBeGreaterThan(0)
})
