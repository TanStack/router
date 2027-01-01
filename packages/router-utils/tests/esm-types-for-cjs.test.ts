import { describe, expect, it } from 'vitest'
import { esmTypesForCjs } from '../esm-types-for-cjs'

// TypeScript's `node16` rules: a CommonJS declaration file names an ESM-only
// package's types in import mode, or a `.cts` consumer fails with TS1479.
const CJS = '/pkg/dist/cjs/planners/route.d.cts'

describe('esmTypesForCjs', () => {
  it('names the types in import mode whatever quote and line breaks the emitter used', () => {
    const out = esmTypesForCjs(
      CJS,
      [
        'import type { WalkHooks } from "@swc-next/walker";',
        'import {',
        '  Program,',
        '  Expression,',
        "} from '@swc-next/parser';",
        'export type {',
        '  Node,',
        '} from "@swc-next/parser";',
        'export declare function f(n: Expression): Program;',
      ].join('\n'),
    )
    expect(out).toBe(
      [
        `import type { WalkHooks } from '@swc-next/walker' with { 'resolution-mode': 'import' };`,
        `import type {\n  Program,\n  Expression,\n} from '@swc-next/parser' with { 'resolution-mode': 'import' };`,
        `export type {\n  Node,\n} from '@swc-next/parser' with { 'resolution-mode': 'import' };`,
        'export declare function f(n: Expression): Program;',
      ].join('\n'),
    )
  })

  it('drops a `type` modifier the clause makes needless', () => {
    expect(
      esmTypesForCjs(
        CJS,
        "import { type Node, Program } from '@swc-next/parser';",
      ),
    ).toBe(
      `import type { Node, Program } from '@swc-next/parser' with { 'resolution-mode': 'import' };`,
    )
  })

  it('reads no comment as a reference', () => {
    const text = `/** Nodes of '@swc-next/parser'. */\n// from "@swc-next/parser"\nexport declare const x: 1;`
    expect(esmTypesForCjs(CJS, text)).toBe(text)
  })

  it.each([
    [
      'beside one in import mode',
      `export declare function f(a: import('@swc-next/parser', { with: { 'resolution-mode': 'import' } }).Node, b: import('@swc-next/parser').Node): void;`,
    ],
    [
      'on its own',
      'export declare function f(n: import("@swc-next/parser").Node): void;',
    ],
    ['to a value', "export { walk } from '@swc-next/walker';"],
  ])('fails the build on a reference it cannot rewrite %s', (_, content) => {
    expect(() => esmTypesForCjs(CJS, content)).toThrow(CJS)
  })

  it('leaves ESM declarations alone', () => {
    const esm = "import type { Node } from '@swc-next/parser';"
    expect(esmTypesForCjs('/pkg/dist/esm/a.d.ts', esm)).toBe(esm)
  })
})
