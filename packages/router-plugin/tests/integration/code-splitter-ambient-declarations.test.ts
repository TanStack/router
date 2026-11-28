// Host transforms inline an ambient enum's members (Oxc: `declare enum` and
// `declare const enum`, SWC: `declare const enum`): a split chunk reading the
// enum gets a copy of the declaration, or reads a name that exists nowhere.
import { describe, expect, it } from 'vitest'
import { build, head, routeApp } from '../build-harness'

type Bundler = 'vite' | 'rspack'

const tsconfig = JSON.stringify({
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    jsx: 'react-jsx',
    strict: true,
  },
})

async function loaderAndComponent(bundler: Bundler, declaration: string) {
  const app = await build({
    bundler,
    env: 'ssr',
    minify: false,
    prefix: '.regression-build-',
    files: routeApp(
      `${head}${declaration}
export const Route = createFileRoute('/')({
  loader: () => Flags.On,
  component: () => <p>{Flags.On}</p>,
})
`,
      { files: { 'tsconfig.json': tsconfig } },
    ),
  })
  try {
    const { result } = await app.run(
      `const { component, loader } = entry.Route.options
let rendered
try {
  rendered = await entry.render(component)
} catch (error) {
  rendered = error.name
}
return [loader(), rendered, typeof component.preload]`,
    )
    return result
  } finally {
    await app.dispose()
  }
}

describe('a split component reads a member of an ambient enum the route module declares', () => {
  it.each<{ declaration: string; bundler: Bundler }>([
    ...(['vite', 'rspack'] as const).flatMap((bundler) => [
      { declaration: 'export declare const enum Flags { On = 1 }', bundler },
      { declaration: 'declare const enum Flags { On = 1 }', bundler },
    ]),
    // (SWC inlines no `declare enum`)
    { declaration: 'export declare enum Flags { On = 1 }', bundler: 'vite' },
  ])('$declaration ($bundler)', async ({ declaration, bundler }) => {
    expect(await loaderAndComponent(bundler, declaration)).toEqual([
      1,
      '<p>1</p>',
      'function',
    ])
  })
})
