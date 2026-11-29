/**
 * User code the Start compiler does not own keeps working in real production
 * builds (SPEC J4.14, J4.17, G3, G12): `__NO_SIDE_EFFECTS__` annotations,
 * decorators, `assert` import attributes, and browser-only code in an `ssr:
 * false` route next to a server fn.
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'

const trackModule = `export const track = (label) => {
  ;(globalThis.__tracked ??= []).push(label)
}
`

describe.each(startBundlers)('%s build', (bundler) => {
  test.each([
    {
      name: 'a function',
      declaration: (name: string) => `/* #__NO_SIDE_EFFECTS__ */
export function ${name}(label: string) {
  track(label)
  return 'label:' + label
}`,
    },
    {
      name: 'an arrow function',
      declaration: (name: string) => `/* @__NO_SIDE_EFFECTS__ */
export const ${name} = (label: string) => {
  track(label)
  return 'label:' + label
}`,
    },
  ])(
    'an unused call of $name annotated __NO_SIDE_EFFECTS__ is dropped, a consumed one runs',
    async ({ declaration }) => {
      const files = {
        'src/track.ts': trackModule,
        'src/plain.ts': `import { track } from './track'
${declaration('plainLabel')}
plainLabel('plain-unused')
export const plainUsed = () => plainLabel('plain-used')
`,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { track } from './track'
${declaration('makeLabel')}
makeLabel('unused')
export const fn = createServerFn().handler(async () => makeLabel('handler'))
export const clientLabel = () => makeLabel('client')
`,
        'src/client-entry.ts': `export { fn, clientLabel } from './fns'
export { plainUsed } from './plain'
`,
        'src/ssr-entry.ts': `export { fn } from './fns'
export { plainUsed } from './plain'
${callByIdExports}`,
      }
      const { client, ssr } = await buildStart({
        bundler,
        files,
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      })
      const tracked = `[...(globalThis.__tracked ?? [])]`
      const clientRun =
        await client.run(`const values = [entry.clientLabel(), entry.plainUsed()]
return { values, tracked: ${tracked} }`)
      const ssrRun = await ssr.run(`${callByIdPrelude}const values = [
  await callById(serverFnId(entry.fn)),
  entry.plainUsed(),
]
return { values, tracked: ${tracked} }`)
      for (const run of [clientRun, ssrRun]) {
        expect(
          (run.result as { tracked: Array<string> }).tracked,
        ).not.toContain('plain-unused')
      }
      expect({ client: clientRun.result, ssr: ssrRun.result }).toEqual({
        client: {
          values: ['label:client', 'label:plain-used'],
          tracked: expect.not.arrayContaining(['unused']),
        },
        ssr: {
          values: ['label:handler', 'label:plain-used'],
          tracked: expect.not.arrayContaining(['unused']),
        },
      })
    },
  )

  const decoratedApp = () => {
    const decorators = `export const tagged: Array<string> = []
export function tag(name: string) {
  return (target: unknown) => {
    tagged.push(name)
    return target
  }
}
`
    return buildStart({
      bundler,
      files: {
        'tsconfig.json': JSON.stringify({
          compilerOptions: { experimentalDecorators: true },
        }),
        'src/decorators.ts': decorators,
        'src/config.json': `{ "theme": "dark" }`,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { tag, tagged } from './decorators'
import config from './config.json' assert { type: 'json' }

@tag('MARK_REPOSITORY')
class Repository {
  read() {
    return 'MARK_FROM_REPOSITORY'
  }
}

@tag('widget')
export class Widget {
  label() {
    return 'widget:' + config.theme
  }
}

export const fn = createServerFn().handler(async () => [
  new Repository().read(),
  config.theme,
  [...tagged].sort(),
])
`,
        'src/client-entry.ts': `export { fn, Widget } from './fns'
export { tagged } from './decorators'
`,
        'src/ssr-entry.ts': `export { fn } from './fns'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
  }

  // SPEC J2.17: `assert` stays supported and reaches the bundler as `with`.
  test('a server fn module with decorated classes and an assert import attribute builds and runs', async () => {
    const { client, ssr } = await decoratedApp()
    expect(
      (
        await client.run(
          `return { label: new entry.Widget().label(), tagged: entry.tagged }`,
        )
      ).result,
    ).toEqual({
      label: 'widget:dark',
      tagged: expect.arrayContaining(['widget']),
    })
    expect(
      (
        await ssr.run(
          `${callByIdPrelude}return await callById(serverFnId(entry.fn))`,
        )
      ).result,
    ).toEqual([
      'MARK_FROM_REPOSITORY',
      'dark',
      expect.arrayContaining(['MARK_REPOSITORY']),
    ])
  })

  test('the decorated class only a server fn handler uses is not in the client bundle', async () => {
    const { client } = await decoratedApp()
    expect(client.where('MARK_FROM_REPOSITORY')).toBe('nowhere')
  })

  // SPEC J4.2: production answers the HTTP call only of a server fn the emitted
  // client code calls, here the click handler.
  test('an ssr: false route with browser-only code in its component and a server fn', async () => {
    const files = {
      'src/routes/canvas.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
export const getMessage = createServerFn().handler(async () => 'MARK_SERVER_MESSAGE')
export const Route = createFileRoute('/canvas')({
  ssr: false,
  component: CanvasPage,
})
function CanvasPage() {
  const canvas = window.document.createElement('canvas')
  canvas.onclick = () => getMessage()
  return 'MARK_CANVAS_' + canvas.tagName
}
`,
      'src/client-entry.ts': `export { getRouter } from './router'
export { renderPath } from '../harness/render'
`,
      'src/ssr-entry.ts': `export { getRouter } from './router'
export { renderPath } from '../harness/render'
export { getMessage } from './routes/canvas'
${callByIdExports}`,
    }
    const { client, ssr } = await buildStart({
      bundler,
      files,
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    const { result } = await ssr.run(`${callByIdPrelude}return {
  page: await entry.renderPath(entry.getRouter().routeTree, '/canvas'),
  message: await callById(serverFnId(entry.getMessage)),
}`)
    expect(result).toEqual({
      page: expect.not.stringContaining('MARK_CANVAS'),
      message: 'MARK_SERVER_MESSAGE',
    })
    expect(
      (
        await client.run(
          `return await entry.renderPath(entry.getRouter().routeTree, '/canvas')`,
        )
      ).result,
    ).toContain('MARK_CANVAS_CANVAS')
  })
})
