import { expect, test } from 'vitest'
import { getScriptPreloadAttrs } from '../src/manifest'
import type { ManifestAssetLink } from '../src/manifest'

const urls = Array.from({ length: 128 }, (_, i) => `/assets/chunk-${i}.js`)
const links = urls.map(
  (href) => ({ href, crossOrigin: 'use-credentials' }) as const,
)
const mixed = urls.map((url, i) => (i % 4 ? url : links[i]!))
let result: ReturnType<typeof project> = []

function project(assets: Array<ManifestAssetLink>) {
  return assets.map((link) => getScriptPreloadAttrs(undefined, link))
}

for (const [name, assets] of [
  ['URL', urls],
  ['credentialed', links],
  ['mixed', mixed],
] as const) {
  test(`project 128 ${name} script preloads`, async ({ bench }) => {
    expect(project(assets).map((attrs) => attrs.href)).toEqual(urls)
    await bench(name, () => {
      result = project(assets)
    }).run()
  })
}

void result
