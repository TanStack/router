// A CommonJS consumer of the compiler core's types (`test:build`): its
// `.d.cts` files name ESM-only Yuku's types in import mode
import { compileModule, walk } from '@tanstack/router-utils/compiler'
import { propertyKeyName } from '@tanstack/router-utils/syntax'
import type { YukuNode } from '@tanstack/router-utils/compiler'

export function visit(node: YukuNode): void {
  walk(node, {})
  propertyKeyName(node)
}

export const compile: typeof compileModule = compileModule
