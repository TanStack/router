// An Rsbuild app whose path has a `#` (Rspack escapes it in module ids): the
// page of a route preloads the route's split chunk (SPEC J2.22).
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rsbuildEntries } from '../route-css-cases'
import { pageApp } from '../importProtection/hosts'
import { pageRoute } from './route-set-reload-app'

test('the page of a route preloads its split component', async () => {
  const build = await buildStart({
    bundler: 'rsbuild',
    prefix: '.start-build-harness-rsbuild C# project #2-',
    files: {
      ...rsbuildEntries,
      'src/routes/__root.tsx': pageApp['src/routes/__root.tsx'],
      'src/routes/index.tsx': pageRoute('/', 'MARK_INDEX'),
      'src/routes/a.tsx': pageRoute('/a', 'MARK_PAGE_A'),
    },
  })
  expect(build.client.where('MARK_PAGE_A')).toBe('lazy')
  const { url } = await build.preview()
  const html = await (await fetch(new URL('/a', url))).text()
  const preloaded: Array<string> = []
  for (const [tag] of html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*>/g)) {
    const href = /\bhref="([^"]+)"/.exec(tag)![1]!
    preloaded.push(await (await fetch(new URL(href, url))).text())
  }
  expect(preloaded.some((code) => code.includes('MARK_PAGE_A'))).toBe(true)
})
