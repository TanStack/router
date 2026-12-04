/**
 * An RSC app whose server function resolver cannot settle: `once.cjs` turns
 * `fn1.ts` (a server fn named like the one of `fn0.ts` calling it) into a
 * plain function after its first load on the server.
 */
import path from 'node:path'

export const resolverRepeatFiles = {
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { fn1 } from '../fn0'
export const Route = createFileRoute('/')({
  loader: async () => ({ value: await fn1() }),
  component: Home,
})
function Home() {
  return <main data-testid="value">{Route.useLoaderData().value}</main>
}
`,
  'src/fn0.ts': `import { createServerFn } from '@tanstack/react-start'
import { fn1 as next } from './fn1'
export const fn1 = createServerFn().handler(() => next())
`,
  'src/fn1.ts': `import { createServerFn } from '@tanstack/react-start'
export const fn1 = createServerFn().handler(() => 'DEEP_VALUE')
`,
  'once.cjs': `let loads = 0
module.exports = function (source) {
  this.cacheable(false)
  return ++loads === 1 ? source : "export const fn1 = () => 'PLAIN'\\n"
}
`,
}

export function resolverRepeatRspack(
  config: { context?: string; module: { rules?: Array<unknown> } },
  { environment }: { environment: { name: string } },
): void {
  if (environment.name === 'ssr') {
    ;(config.module.rules ??= []).push({
      enforce: 'pre',
      test: /fn1\.ts$/,
      use: [path.join(config.context!, 'once.cjs')],
    })
  }
}
