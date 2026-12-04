import { describe, expect, it } from 'vitest'
import { yukuTypesForCjs } from '../src/yuku-cjs-declarations'

// TypeScript's `node16` rules: a CommonJS declaration file names an ESM-only
// package's types in import mode, or a `.cts` consumer fails with TS1479.
const CJS = '/pkg/dist/cjs/planners/route.d.cts'

describe('yukuTypesForCjs', () => {
  it('names the types in import mode whatever quote and line breaks the emitter used', () => {
    const out = yukuTypesForCjs(
      CJS,
      [
        'import type { Node } from "yuku";',
        'import {',
        '  Program,',
        '  Expression,',
        "} from 'yuku';",
        'export {',
        '  walk,',
        '} from "yuku";',
        'export declare function f(n: Node): Program;',
      ].join('\n'),
    )
    expect(out).toBe(
      [
        `import type { Node } from 'yuku' with { 'resolution-mode': 'import' };`,
        `import type {\n  Program,\n  Expression,\n} from 'yuku' with { 'resolution-mode': 'import' };`,
        `export declare const walk: typeof import('yuku', { with: { 'resolution-mode': 'import' } }).walk;`,
        'export declare function f(n: Node): Program;',
      ].join('\n'),
    )
  })

  it('names the types of a mixed re-export in import mode and declares its values', () => {
    expect(
      yukuTypesForCjs(CJS, "export { type Node, walk as visit } from 'yuku';"),
    ).toBe(
      [
        `export type { Node } from 'yuku' with { 'resolution-mode': 'import' };`,
        `export declare const visit: typeof import('yuku', { with: { 'resolution-mode': 'import' } }).walk;`,
      ].join('\n'),
    )
    expect(
      yukuTypesForCjs(CJS, "import { type Node, Program } from 'yuku';"),
    ).toBe(
      `import type { Node, Program } from 'yuku' with { 'resolution-mode': 'import' };`,
    )
  })

  it('reads no comment as a reference', () => {
    const text = `/** Nodes of 'yuku'. */\n// from "yuku"\nexport declare const x: 1;`
    expect(yukuTypesForCjs(CJS, text)).toBe(text)
  })

  it('fails the build on a reference it cannot rewrite beside one in import mode', () => {
    expect(() =>
      yukuTypesForCjs(
        CJS,
        `export declare function f(a: import('yuku', { with: { 'resolution-mode': 'import' } }).Node, b: import('yuku').Node): void;`,
      ),
    ).toThrow(CJS)
  })

  it('fails the build on a reference it cannot rewrite', () => {
    expect(() =>
      yukuTypesForCjs(
        CJS,
        'export declare function f(n: import("yuku").Node): void;',
      ),
    ).toThrow(CJS)
  })

  it('leaves ESM declarations alone', () => {
    const esm = "import type { Node } from 'yuku';"
    expect(yukuTypesForCjs('/pkg/dist/esm/a.d.ts', esm)).toBe(esm)
  })
})
