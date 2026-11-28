/**
 * An import moved into a split chunk keeps its attributes (SPEC J2.16, J2.17):
 * webpack loads a `.txt` holding JSON only through `type: 'json'`.
 */
import { describe, expect, it } from 'vitest'
import { build, routeApp } from '../build-harness'
import { head } from '../route-app'

describe('the attribute of an import moved into the chunk still applies (webpack)', () => {
  it.each([
    { name: 'an import attribute', attribute: `with { type: 'json' }` },
    { name: 'an import assertion', attribute: `assert { type: 'json' }` },
    {
      name: 'an import assertion after a comment naming it',
      attribute: `/* assert */ assert { type: 'json' }`,
    },
  ])('$name', async ({ attribute }) => {
    const app = await build({
      bundler: 'webpack',
      env: 'client',
      minify: false,
      files: routeApp(
        `${head}import data from '../data.txt' ${attribute}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: () => <p>{data.title}</p>,
})
`,
        { env: 'client', files: { 'data.txt': '{ "title": "MARK_JSON" }' } },
      ),
    })
    try {
      const run = await app.run(
        `await entry.mount(entry.Route.options.component)\nreturn entry.Route.options.loader()`,
      )
      expect(run.result).toBe('data')
      expect(run.html).toContain('<p>MARK_JSON</p>')
      expect(app.where('MARK_JSON')).toBe('lazy')
    } finally {
      await app.dispose()
    }
  })
})
