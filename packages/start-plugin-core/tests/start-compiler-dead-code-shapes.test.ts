import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import {
  deadCodeShapes,
  depSource,
  recordFile,
  shapeSetup,
} from '@tanstack/compiler-test-utils/dead-code-shapes'
import { closeAfterAll } from './file-end'
import {
  callServerFnThroughCallers,
  createStartHost,
  fromPage,
  inPage,
  serveCase,
  settle,
  throwsError,
} from './regression-helpers'
import type { StartHost } from './start-host'
import type { PageSettled, ServedCase } from './regression-helpers'

// SPEC G16, J4.1, J4.9–J4.12: a removal takes with it what only the removed code used, whatever the code in
// between: the environment it leaves does not load the module only it imported. Kept code keeps what it reads;
// code dead before the transform keeps running (G3).

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)

type Environment = 'client' | 'ssr'

async function read(
  served: ServedCase,
  environment: Environment,
  expression: string,
) {
  if (environment === 'client') {
    return inPage(served, `return ${expression}`)
  }
  const module = await served.ssr()
  return (new Function('module', `return (${expression})`) as any)(module)
}

async function settled(served: ServedCase, environment: Environment) {
  if (environment === 'client') {
    return fromPage(
      await inPage<PageSettled>(served, 'return settle(module.fn)'),
    )
  }
  return settle((await served.ssr()).fn)
}

interface Removal {
  name: string
  /** The environment the removed code leaves. */
  removedFrom: Environment
  code: (root: string) => string
  check: (served: ServedCase, expected: unknown) => Promise<void>
}

const removals: Array<Removal> = [
  {
    name: 'a server fn handler',
    removedFrom: 'client',
    code: (root) => `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => ${root})`,
    check: async (served, expected) => {
      expect(await callServerFnThroughCallers(served, 'module.fn')).toEqual(
        expected,
      )
    },
  },
  {
    name: 'a createServerOnlyFn body',
    removedFrom: 'client',
    code: (root) => `import { createServerOnlyFn } from '@tanstack/react-start'
export const fn = createServerOnlyFn(() => ${root})`,
    check: async (served, expected) => {
      expect([
        await settled(served, 'client'),
        await settled(served, 'ssr'),
      ]).toEqual([throwsError, expected])
    },
  },
  {
    name: 'an isomorphic .server()',
    removedFrom: 'client',
    code: (root) => `import { createIsomorphicFn } from '@tanstack/react-start'
export const fn = createIsomorphicFn().server(() => ${root}).client(() => 'client')`,
    check: async (served, expected) => {
      expect([
        await settled(served, 'client'),
        await settled(served, 'ssr'),
      ]).toEqual(['client', expected])
    },
  },
  {
    name: 'a createClientOnlyFn body',
    removedFrom: 'ssr',
    code: (root) => `import { createClientOnlyFn } from '@tanstack/react-start'
export const fn = createClientOnlyFn(() => ${root})`,
    check: async (served, expected) => {
      expect([
        await settled(served, 'client'),
        await settled(served, 'ssr'),
      ]).toEqual([expected, throwsError])
    },
  },
  {
    name: 'an isomorphic .client()',
    removedFrom: 'ssr',
    code: (root) => `import { createIsomorphicFn } from '@tanstack/react-start'
export const fn = createIsomorphicFn().server(() => 'server').client(() => ${root})`,
    check: async (served, expected) => {
      expect([
        await settled(served, 'client'),
        await settled(served, 'ssr'),
      ]).toEqual([expected, 'server'])
    },
  },
]

describe.each(removals)('$name', (removal) => {
  // J4.11: dropped whatever the file's name
  const dep = removal.removedFrom === 'client' ? 'dep.server' : 'dep'
  for (const shape of deadCodeShapes) {
    test(`takes with it what only it uses through ${shape.name}`, async () => {
      const kept = shape.kept
        ? `\nexport const kept = () => ${shape.kept.expression}
export { ${shape.kept.binding} as aliased }`
        : ''
      const served = await serveCase(host, {
        'module.tsx': `${shapeSetup(shape, `./${dep}`)}
${removal.code(shape.root)}${kept}`,
        [`${dep}.ts`]: depSource,
        ...recordFile,
      })
      await removal.check(served, shape.expected)
      if (shape.kept) {
        expect(
          await read(
            served,
            removal.removedFrom,
            '[module.kept(), module.aliased()]',
          ),
        ).toEqual([shape.kept.expected, 'dep'])
      } else {
        expectNotLoaded(
          removal.removedFrom === 'client'
            ? await served.loads()
            : await served.serverLoads(),
          [`./${dep}`],
        )
      }
      if (shape.alreadyDead) {
        expect(
          removal.removedFrom === 'client'
            ? await read(
                served,
                'client',
                `[...(await load('record.ts')).calls]`,
              )
            : (await served.ssr('record.ts')).calls,
        ).toContain('dead')
      }
    })
  }
})

// SPEC J4.12: function-local declarations only the removed code read go with it, any statement shape
describe('function-local declarations only the removed code read', () => {
  test.each<{ name: string; body: string; expected: unknown }>([
    {
      name: 'two declarators of one statement',
      body: `const a = 1, b = 2
  const run = createServerOnlyFn(() => a + b)
  return run()`,
      expected: 3,
    },
    {
      name: 'three declarators of one statement',
      body: `const a = 1, b = 2, c = 3
  const run = createServerOnlyFn(() => a + b + c)
  return run()`,
      expected: 6,
    },
    {
      name: 'a kept declarator between two orphaned ones',
      body: `const a = 1, b = 2, c = 3
  const run = createServerOnlyFn(() => a + c)
  return run() + b`,
      expected: 6,
    },
    {
      name: 'declarators without initialisers',
      body: `let a, b
  const run = createServerOnlyFn(() => { a = 1; b = 2; return a + b })
  return run()`,
      expected: 3,
    },
    // an impure initialiser stays as an expression that still parses
    {
      name: 'an impure object literal',
      body: `const options = { label: String(1), size: 2 }
  const run = createServerOnlyFn(() => options.size)
  return run()`,
      expected: 2,
    },
    {
      name: 'an impure function expression',
      body: `const value = function () { return 3 }()
  const run = createServerOnlyFn(() => value)
  return run()`,
      expected: 3,
    },
    {
      name: 'an impure class expression',
      body: `const Box = class { static value = String(4) }
  const run = createServerOnlyFn(() => Box.value)
  return run()`,
      expected: '4',
    },
  ])('$name', async ({ body, expected }) => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
export function fn() {
  ${body}
}
`,
    })
    expect([
      await settled(served, 'client'),
      await settled(served, 'ssr'),
    ]).toEqual([throwsError, expected])
  })

  // each declaration is orphaned once the next goes, ten steps away
  test('a chain of declarations, each read only by the next', async () => {
    const chain = Array.from(
      { length: 10 },
      (_, i) => `const step${i} = ${i === 0 ? 'dep.value' : `step${i - 1}`}`,
    ).join('\n  ')
    const served = await serveCase(host, {
      'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
import { dep } from './dep.server'
export function fn() {
  ${chain}
  const run = createServerOnlyFn(() => step9)
  return run()
}
`,
      'dep.server.ts': depSource,
    })
    expect([
      await settled(served, 'client'),
      await settled(served, 'ssr'),
    ]).toEqual([throwsError, 'dep'])
    expectNotLoaded(await served.loads(), ['./dep.server'])
  })
})

// SPEC G16, J4.12: a destructured binding only removed code read goes beside kept siblings; an array element
// leaves a hole so the iterator steps as often (G3)
describe('destructured bindings only the removed code read', () => {
  test('an object pattern with a rest element', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
import { dep } from './dep.server'
const source: Record<string, string | undefined> = { kept: 'kept', extra: 'extra' }
const { picked = dep.value, kept, ...others } = source
export const keptValue = kept
export const fn = createServerOnlyFn(() => [picked, others.extra])
`,
      'dep.server.ts': depSource,
    })
    expect([
      await settled(served, 'client'),
      await settled(served, 'ssr'),
    ]).toEqual([throwsError, ['dep', 'extra']])
    expect(await read(served, 'client', 'module.keptValue')).toBe('kept')
    expectNotLoaded(await served.loads(), ['./dep.server'])
  })

  test('a function-level pattern whose every binding the removed code read', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
import { dep } from './dep.server'
export function fn() {
  const { value, ...rest } = dep
  const run = createServerOnlyFn(() => [value, Object.keys(rest).length])
  return run()
}
`,
      'dep.server.ts': depSource,
    })
    expect([
      await settled(served, 'client'),
      await settled(served, 'ssr'),
    ]).toEqual([throwsError, ['dep', 0]])
    expectNotLoaded(await served.loads(), ['./dep.server'])
  })

  test('an array pattern reading an iterator', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
export const steps: Array<number> = []
function* sequence() {
  steps.push(1)
  yield 'kept'
  steps.push(2)
  yield 'dropped'
  steps.push(3)
}
const [kept, dropped] = sequence()
export const keptValue = kept
export const fn = createServerOnlyFn(() => dropped)
`,
    })
    expect([
      await settled(served, 'client'),
      await settled(served, 'ssr'),
    ]).toEqual([throwsError, 'dropped'])
    expect(
      await read(served, 'client', '[module.keptValue, module.steps]'),
    ).toEqual(['kept', [1, 2]])
  })
})
