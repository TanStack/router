import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'

if (process.env.NODE_ENV !== 'production') {
  throw new Error('Generate the hydration fixture in production mode')
}
const { renderFixture } = await import('./dist/server/server.js')
let plain
for (const file of ['fixture', 'matches', 'split']) {
  const html = await renderFixture(file)
  const dom = new JSDOM(html)
  try {
    const scriptElements = [...dom.window.document.querySelectorAll('script')]
    assert.ok(scriptElements.length > 0)
    assert.ok(scriptElements.every((script) => !script.src))
    const scripts = scriptElements.map((script) => script.textContent)
    assert.ok(scripts.some((script) => script.includes('$_TSR')))
    for (const script of scriptElements) {
      script.remove()
    }
    if (file === 'matches') {
      plain = dom.serialize()
    } else if (file === 'split') {
      assert.equal(
        dom.serialize(),
        plain,
        'Preloaded and eager SSR markup must match',
      )
    }
    await writeFile(
      new URL(`./dist/${file}.json`, import.meta.url),
      JSON.stringify({ html, scripts }),
    )
  } finally {
    dom.window.close()
  }
}
