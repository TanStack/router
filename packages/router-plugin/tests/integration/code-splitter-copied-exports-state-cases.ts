/**
 * Rows of the build and dev copied-exports-state tests. The route is
 * `routes/index.tsx` (without its `createFileRoute` import); scripts call
 * `render(option, props?)` and read the `reexports` an importer of the route
 * file re-exports from `imported`.
 */
export type Case = {
  name: string
  route: string
  files?: Record<string, string>
  reexports?: string
  script: string
  expected: unknown
}

export const fire = `() => {
    ;(globalThis.__fired = (globalThis.__fired ?? 0) + 1)
  }`

const listeners = `const listeners: Array<() => void> = []
export function subscribe(fn: () => void) {
  listeners.push(fn)
}
export function emit() {
  listeners.forEach((fn) => fn())
}
function Page() {
  subscribe(${fire})
  return <p>subscribed</p>
}
function Failed() {
  emit()
  return <p>emitted</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: Failed,
})
`

const thrownClass = `export class NotAllowed extends Error {}
function Page(): never {
  throw new NotAllowed('no')
}
function Failed({ error }: { error: unknown }) {
  return <p>{String(error instanceof NotAllowed)}</p>
}
export const Route = createFileRoute('/')({
  component: Page,
  errorComponent: Failed,
})
`

const catchComponent = `let caught
try {
  await render('component')
} catch (error) {
  caught = error
}`

export const contextRoute = (create: string) => ({
  route: `import { createContext } from 'react'
import { Child } from '../child'
export const Ctx = ${create}
function Page() {
  return (
    <Ctx.Provider value="provided">
      <Child />
    </Ctx.Provider>
  )
}
export const Route = createFileRoute('/')({ component: Page })
`,
  files: {
    'child.tsx': `import { useContext } from 'react'
import { Ctx } from './routes/index'
export function Child() {
  return <b>{useContext(Ctx)}</b>
}
`,
  },
  script: `return await render('component')`,
  expected: '<b>provided</b>',
})

/** `dev` is the title of the row in the dev test. */
export const moduleState: Array<Case & { dev: string }> = [
  {
    name: 'two split options share the private state their exported accessors close over',
    dev: 'is shared by two split options',
    route: listeners,
    script: `const a = await render('component')
const b = await render('errorComponent', { error: new Error('x') })
return [a, b, globalThis.__fired ?? 0]`,
    expected: ['<p>subscribed</p>', '<p>emitted</p>', 1],
  },
  {
    name: 'an importer of the route file and a split option share it',
    dev: 'is shared by an importer of the route file and a split option',
    route: listeners,
    reexports: 'subscribe',
    script: `imported.subscribe(${fire})
const b = await render('errorComponent', { error: new Error('x') })
return [b, globalThis.__fired ?? 0]`,
    expected: ['<p>emitted</p>', 1],
  },
  {
    name: 'two importer-side calls through the route file share it',
    dev: 'is shared by two importer-side calls through the route file',
    route: listeners,
    reexports: 'subscribe, emit',
    script: `imported.subscribe(${fire})
imported.emit()
return globalThis.__fired ?? 0`,
    expected: 1,
  },
]

export const identity: Array<Case> = [
  {
    name: 'a thrown exported class is recognised by instanceof in the errorComponent chunk',
    route: thrownClass,
    script: `${catchComponent}
return await render('errorComponent', { error: caught })`,
    expected: '<p>true</p>',
  },
  {
    name: 'a thrown exported class is recognised by instanceof in an importer of the route file',
    route: thrownClass,
    reexports: 'NotAllowed',
    script: `${catchComponent}
return caught instanceof imported.NotAllowed`,
    expected: true,
  },
  {
    name: 'a @__PURE__ context the route component provides reaches a consumer importing it from the route file',
    ...contextRoute(`/* @__PURE__ */ createContext('default')`),
  },
  {
    name: 'an exported sentinel an exported function returns compares equal through the route file',
    route: `export const EMPTY: ReadonlyArray<string> = []
export function pick(list: ReadonlyArray<string>) {
  return list.length === 0 ? EMPTY : list
}
function Page() {
  return <p>{String(pick([]) === EMPTY)}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'EMPTY, pick',
    script: `const html = await render('component')
return [html, imported.pick([]) === imported.EMPTY]`,
    expected: ['<p>true</p>', true],
  },
  {
    name: 'an exported constructor function is recognised by instanceof in an importer of the route file',
    route: `export function Point(this: any, x: number) {
  this.x = x
}
export function isPoint(v: unknown) {
  return v instanceof Point
}
function Page() {
  return <p>{String(isPoint(new (Point as any)(1)))}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'Point, isPoint',
    script: `const html = await render('component')
return [html, imported.isPoint(new imported.Point(1))]`,
    expected: ['<p>true</p>', true],
  },
  {
    name: 'an exported function sentinel compares equal through two exports of the route file',
    route: `export const DEFAULT = () => {}
export function isDefault(cb: unknown) {
  return cb === DEFAULT
}
function Page() {
  return <p>{String(isDefault(DEFAULT))}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'DEFAULT, isDefault',
    script: `const html = await render('component')
return [html, imported.isDefault(imported.DEFAULT)]`,
    expected: ['<p>true</p>', true],
  },
  {
    name: "a copied exported function held by an exported object is the importer's instance",
    route: `export function helper() {
  return 1
}
export const config = { helper }
function Page() {
  return <p>{config.helper() + helper()}</p>
}
export const Route = createFileRoute('/')({ component: Page })
`,
    reexports: 'helper, config',
    script: `const html = await render('component')
return [html, imported.config.helper === imported.helper]`,
    expected: ['<p>2</p>', true],
  },
]
