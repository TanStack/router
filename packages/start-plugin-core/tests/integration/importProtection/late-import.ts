import type { Plugin } from 'vite'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'

/**
 * Vite and Rsbuild plugins that add `code` at the top of `src/late.[jt]s` after
 * Start's compile; a record maps `dir` to the code of `src/<dir>/late.[jt]s`.
 */
export const lateImport = (
  code: string | Record<string, string>,
): {
  viteConfig: { plugins: Array<Plugin> }
  rsbuildConfig: RsbuildConfig
} => {
  const codes = typeof code === 'string' ? { '': code } : code
  const codeOf = (id: string) => {
    const dir = /\/src\/(?:([^/]+)\/)?late\.[jt]s$/.exec(id)
    return dir ? codes[dir[1] ?? ''] : undefined
  }
  return {
    viteConfig: {
      plugins: [
        {
          name: 'late-import',
          transform(text: string, id: string) {
            const added = codeOf(id)
            return added === undefined ? null : added + text
          },
        } satisfies Plugin,
      ],
    },
    rsbuildConfig: {
      plugins: [
        {
          name: 'late-import',
          setup(api) {
            api.transform(
              { test: /\/src\/(?:[^/]+\/)?late\.[jt]s$/ },
              ({ code: text, resourcePath }) => ({
                code: (codeOf(resourcePath) ?? '') + text,
              }),
            )
          },
        } satisfies RsbuildPlugin,
      ],
    },
  }
}
