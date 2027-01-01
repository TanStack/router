// A CommonJS consumer of the compiler core's types (`test:build`): its
// `.d.cts` files name the ESM-only parser's types in import mode
import { compileModule, walk } from '@tanstack/router-utils/compiler'
import { propertyKeyName } from '@tanstack/router-utils/syntax'
import type { Node } from '@tanstack/router-utils/compiler'

export function visit(node: Node): void {
  walk(node, {})
  propertyKeyName(node)
}

export const compile: typeof compileModule = compileModule
