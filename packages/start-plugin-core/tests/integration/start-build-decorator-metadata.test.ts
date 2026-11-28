/**
 * Decorator metadata (`emitDecoratorMetadata`) reads the type of a decorated
 * member by value when the class is defined: a class only that annotation
 * names stays, and the client records it instead of throwing a
 * ReferenceError. In a module with decorators, types keep what they name
 * (`String` for `string`, a class in a union on SWC); what only server code
 * reads still leaves. Vite's Oxc reads the setting from the tsconfig,
 * Rsbuild's SWC from its decorator options.
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../build-harness'
import { buildStart } from '../build-start'

const tsconfig = JSON.stringify({
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    jsx: 'react-jsx',
    strict: true,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    useDefineForClassFields: false,
  },
})

const head = `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
;(Reflect as any).metadata = (key: string, value: any) => (target: any) => {
  if (key === 'design:type') target.constructor.recorded = value?.name
}
const seen = (..._args: Array<unknown>): any => {}
`
const tail = `export const fn = createServerFn().handler(async () => 1)
export const recorded = () => (Entity as any).recorded
`

// (a top-level effect: the module stays wherever an import of it stays)
const server = `;(globalThis as any).setupRan = 'MARK_SETUP_SERVER'
export const setup = () => 1
`

const rows: Array<{
  name: string
  body: string
  recorded: string
  /** The one bundler the row builds with. */
  only?: (typeof startBundlers)[number]
}> = [
  {
    name: 'a class only a decorated member names in its type stays for its metadata',
    body: `class Model {}
export class Entity {
  @seen model!: Model
}
`,
    recorded: 'Model',
  },
  {
    // (`string` serializes to the `String` in the class's scope)
    name: 'a constructor of the module only a type names stays in a module with decorators',
    body: `const String = class Actual {}
export class Entity {
  @seen name!: string
}
export const check = (x?: typeof String) => 1
`,
    recorded: 'Actual',
  },
  {
    name: 'a constructor of the module only server code reads leaves',
    body: `const String = class Actual {}
export const serverOnly = createServerOnlyFn(() => String)
export class Entity {
  @seen name!: string
}
`,
    recorded: 'String',
  },
  // (case 4: SWC drops `never` and records the class; Oxc records `Object`)
  ...startBundlers.map((only) => ({
    name: 'a class a decorated member names in a union with never stays',
    body: `class Two {}
export class Entity {
  @seen t!: Two | never
}
`,
    recorded: only === 'rsbuild' ? 'Two' : 'Object',
    only,
  })),
  {
    // (SWC emits metadata for an abstract member, Oxc drops it)
    name: 'a class only a decorated abstract member names stays',
    body: `class Two {}
export abstract class Entity {
  @seen abstract x: Two
}
`,
    recorded: 'Two',
    only: 'rsbuild',
  },
  {
    name: 'a decorated class only types name stays, with its registration',
    body: `const registry: Array<string> = []
const register = (name: string) => (_target: unknown) => {
  registry.push(name)
}
@register('x-el')
class MyEl {}
export class Entity {
  static get recorded() {
    return registry.join(',') || 'none'
  }
}
export const check = (el?: MyEl) => 1
`,
    recorded: 'x-el',
  },
]

const options = (bundler: (typeof startBundlers)[number]) => ({
  bundler,
  entry: 'src/entry.ts',
  // (unminified: the class keeps its name)
  minify: false,
  ...(bundler === 'rsbuild' && {
    rsbuildConfig: {
      source: { decorators: { version: 'legacy' as const } },
      tools: {
        swc: { jsc: { transform: { decoratorMetadata: true } } },
      },
    },
  }),
})

describe.each(startBundlers)('%s build', (bundler) => {
  test.each(rows.filter((row) => (row.only ?? bundler) === bundler))(
    '$name',
    async ({ body, recorded }) => {
      const build = await buildStart({
        ...options(bundler),
        files: {
          'src/module.ts': head + body + tail,
          'src/entry.ts': `export { recorded } from './module'\n`,
          'tsconfig.json': tsconfig,
        },
      })
      expect((await build.client.run('return entry.recorded()')).result).toBe(
        recorded,
      )
    },
  )

  test("a metadata global's name of the module only server code reads leaves with its call", async () => {
    const build = await buildStart({
      ...options(bundler),
      files: {
        'src/dep.server.ts': server,
        'src/module.ts': `${head}import { setup } from './dep.server'
const Number = setup()
export const getIt = createServerOnlyFn(() => Number)
export class Entity {
  @seen name!: string
}
${tail}`,
        'src/entry.ts': `export { recorded } from './module'\n`,
        'tsconfig.json': tsconfig,
      },
    })
    expect({
      recorded: (await build.client.run('return entry.recorded()')).result,
      setup: build.client.where('MARK_SETUP_SERVER'),
    }).toEqual({ recorded: 'String', setup: 'nowhere' })
  })
})
