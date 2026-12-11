import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'

const dist = resolve(__dirname, '../../dist/esm')

// Collects a built module and the local chunks it imports.
function graph(file: string, seen = new Map<string, string>()) {
  if (!seen.has(file)) {
    const code = readFileSync(file, 'utf8')
    seen.set(file, code)
    for (const [, spec] of code.matchAll(/from\s*["'](\.[^"']+)["']/g)) {
      graph(resolve(dirname(file), spec!), seen)
    }
  }
  return seen
}

test.skipIf(!existsSync(resolve(dist, 'viewCache.js')))(
  'the main entry does not reference React Activity',
  () => {
    const main = graph(resolve(dist, 'index.js'))
    expect(main.has(resolve(dist, 'viewCache.js'))).toBe(false)
    expect([...main.values()].join('\n')).not.toMatch(/\bActivity\b/)
  },
)
