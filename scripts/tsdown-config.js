import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)

/**
 * Keeps class fields native in the matching files. Our tsconfig implies
 * `useDefineForClassFields: false`, with which Rolldown assigns them in the
 * constructor. V8 puts functions that are assigned to a property into the old
 * generation, where each one holds its whole object until the next major GC.
 *
 * Use it only for classes created per request. Safari and Firefox are slower
 * to create objects with native fields, such as a large route tree.
 *
 * @param {RegExp} id
 * @returns {import('tsdown').TsdownPlugin}
 */
export function nativeClassFields(id) {
  return {
    name: 'native-class-fields',
    transform: {
      filter: { id },
      async handler(code, file) {
        const { transformWithOxc } = await import('vite')
        const result = await transformWithOxc(code, file, {
          tsconfig: false,
          typescript: { removeClassFieldsWithoutInitializer: true },
        })
        return { code: result.code, map: result.map, moduleType: 'js' }
      },
    },
  }
}

/**
 * The build shared by all published packages: one output file per source file
 * in `dist/esm`, each with its declarations.
 *
 * @param {import('tsdown').UserConfig & { cjs?: boolean }} options
 * `cjs: true` also builds CommonJS to `dist/cjs`. Everything else is passed to tsdown.
 * @returns {import('tsdown').UserConfig}
 */
export function packageConfig({ cjs = false, ...options }) {
  return {
    tsconfig: 'tsconfig.build.json',
    format: {
      esm: { outDir: 'dist/esm' },
      ...(cjs && { cjs: { outDir: 'dist/cjs' } }),
    },
    clean: ['dist'],
    unbundle: true,
    platform: 'neutral',
    target: false,
    fixedExtension: false,
    sourcemap: true,
    // Everything but relative and absolute paths stays an import, including
    // self-imports, `#` imports and virtual modules.
    deps: { neverBundle: /^(?![a-z]:[\\/])[^./\0]/i },
    dts: {
      typecheck: true,
      generator: 'tsgo',
      // `typescript` is TypeScript 6, for the tools that need its API.
      tsgo: {
        moduleUrl: pathToFileURL(
          require.resolve('@typescript/native/package.json'),
        ).href,
      },
    },
    ...options,
  }
}
