// webpack loader of the build harness: Vite's Oxc transformer for TypeScript
// and JSX, emitting a map composed with the previous loaders'.
import { transformWithOxc } from 'vite'

/**
 * @this {{ async: () => (error: Error | null, code?: string, map?: object) => void, resourcePath: string, getOptions: () => { development?: boolean } }}
 * @param {string} code
 * @param {object | string | undefined} inputMap
 */
export default function oxcLoader(code, inputMap) {
  const callback = this.async()
  const file = this.resourcePath
  const extension = file.slice(file.lastIndexOf('.') + 1)
  const options = this.getOptions()
  const lang = extension.includes('ts')
    ? extension.endsWith('x')
      ? 'tsx'
      : 'ts'
    : 'jsx'
  transformWithOxc(
    code,
    file,
    {
      lang,
      sourcemap: true,
      jsx: {
        runtime: 'automatic',
        development: options.development === true,
        importSource: 'react',
      },
    },
    typeof inputMap === 'string' ? JSON.parse(inputMap) : inputMap,
  ).then(
    (result) => callback(null, result.code, result.map),
    (error) => callback(error),
  )
}
