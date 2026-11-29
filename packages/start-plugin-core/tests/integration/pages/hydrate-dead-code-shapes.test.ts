import { beforeAll, expect, test } from 'vitest'
import {
  deadCodeShapes,
  depSource,
  recordFile,
  shapeSetup,
} from '@tanstack/compiler-test-utils/dead-code-shapes'
import { closeAfterAll } from '../../file-end'
import { createHydrateHost, expectRendersLikeSource } from '../../render'
import type { HydrateHost } from '../../render'

// Split `<Hydrate>` children take what only they used out of the parent,
// whatever the code's shape (SPEC J5.2, J5.6, G16); kept code keeps what it
// reads, and code already dead keeps running (G3).

let hosts: HydrateHost
const openHosts = closeAfterAll()
beforeAll(async () => {
  hosts = await openHosts(() => createHydrateHost())
})

for (const shape of deadCodeShapes) {
  test(`client: the parent drops what only the children use through ${shape.name}`, async () => {
    const kept = shape.kept
      ? `\nexport const kept = () => ${shape.kept.expression}
export { ${shape.kept.binding} as aliased }`
      : ''
    const recorded = shape.alreadyDead
      ? `\nexport { calls as recorded } from './record'`
      : ''
    const { client } = await expectRendersLikeSource(
      hosts,
      `import { Hydrate } from '@tanstack/react-start'
import { load } from '@tanstack/react-start/hydration'
${shapeSetup(shape, './dep')}
export function Page() {
  return <Hydrate when={load()}><p>{${shape.root}}</p></Hydrate>
}${kept}${recorded}`,
      {
        files: { 'dep.ts': depSource, ...recordFile },
        script: shape.kept
          ? 'return [m.kept(), m.aliased()]'
          : shape.alreadyDead
            ? 'return [...m.recorded]'
            : undefined,
      },
    )
    expect(client.html).toContain(`<p>${shape.expected}</p>`)
    if (shape.kept) {
      expect(client.result).toEqual([shape.kept.expected, 'dep'])
    } else {
      expect(client.loaded).not.toContain('./dep')
    }
    if (shape.alreadyDead) {
      expect(client.result).toContain('dead')
    }
  })
}
