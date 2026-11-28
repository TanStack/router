import { bindingNames } from './binding-names'
import { lazyCode, renderClient } from './render'
import type { HydrateHost } from './render'

/**
 * The binding names the compiler introduces when it splits the `<Hydrate>`
 * children of `code` (served client and SSR module, and the split code a
 * hydrating page loads), for fixtures that declare them as user bindings.
 */
export async function generatedNames(hosts: HydrateHost, code: string) {
  const source = bindingNames(code)
  // What the dev server and framework plugin add to every JSX module (digits
  // vary with the imports).
  const control = await hosts.start.case({
    'module.tsx': `import { useState } from 'react'\nexport const Control = () => <p>{String(useState)}</p>\n`,
  })
  const shape = (name: string) => name.replace(/\d+/g, '#')
  const pipeline = new Set<string>()
  for (const environment of ['client', 'ssr'] as const) {
    for (const name of bindingNames(
      await control.served('module.tsx', environment),
    )) {
      pipeline.add(shape(name))
    }
  }
  const client = await renderClient(hosts, code)
  const outputs = [
    await client.case.served('module.tsx', 'client'),
    await client.case.served('module.tsx', 'ssr'),
    ...Object.values(await lazyCode(hosts, client)),
  ]
  const names = new Set<string>()
  for (const output of outputs) {
    for (const name of bindingNames(output)) {
      if (!source.has(name) && !pipeline.has(shape(name))) {
        names.add(name)
      }
    }
  }
  return [...names].sort()
}
