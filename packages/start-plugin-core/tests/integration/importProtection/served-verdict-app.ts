// Apps of the served-verdict tests: a denied file with a plain importer and a pattern importer.
import type { StartBuild } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { Plugin } from 'vite'

export const denied = 'src/lib/db.server.ts'

export const deniedModule = `export const secret = () => 'MARK_SECRET'\n`

export const text = `const text = (value: unknown) =>
  typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
`

/** Pattern import of `src/lib/*.server.ts` from `src/<dir>/`. */
export function patternImporter(
  bundler: 'vite' | 'rsbuild',
  depth: string,
  lazy: boolean,
): string {
  const reach =
    bundler === 'vite'
      ? `const modules = import.meta.glob('${depth}lib/*.server.ts'${lazy ? '' : ', { eager: true }'}) as Record<string, any>
const all = () => Promise.all(Object.values(modules).map((m: any) => ${lazy ? 'm()' : 'm'}))
`
      : `const context = import.meta.webpackContext('${depth}lib', { recursive: false, regExp: /\\.server\\.ts$/${lazy ? `, mode: 'lazy'` : ''} })
const all = () => Promise.all(context.keys().map((key: string) => context(key)))
`
  return `${text}${reach}export const viaGlob = async () => (await all()).map((m: any) => text(m.secret()))
`
}

export const plainImporter = (
  dir: string,
) => `${text}import { secret } from '${dir ? '../' : './'}lib/db.server'
export const viaPlain = () => text(secret())
`

export const options = (
  behavior: 'mock' | 'error',
  extra: ImportProtectionOptions = {},
): ImportProtectionOptions => ({
  behavior,
  mockAccess: 'off',
  exclude: ['src/generated/**'],
  ...extra,
})

export async function uses(build: StartBuild) {
  const { result } = await build.client.run(
    `return { plain: entry.viaPlain(), glob: await entry.viaGlob() }`,
  )
  return result as { plain: string; glob: Array<string> }
}

export const named = ({
  severity,
  text,
}: {
  severity: string
  text: string
}) => (text.includes(denied) ? `${severity} ${denied}` : severity)

/** A user plugin that holds the client `load` of `held` until `first` is compiled, in each build. */
export function holdUntilCompiled(held: string, first: string): Array<Plugin> {
  let release!: () => void
  let compiled!: Promise<void>
  const client = (environment: { name: string }) =>
    environment.name === 'client'
  return [
    {
      name: 'test:hold-load',
      enforce: 'pre',
      applyToEnvironment: client,
      buildStart() {
        compiled = new Promise<void>((resolve) => (release = resolve))
      },
      async load(id) {
        if (id.endsWith(held)) {
          await compiled
        }
        return null
      },
    },
    {
      name: 'test:compiled',
      applyToEnvironment: client,
      transform: {
        order: 'post',
        handler(_code, id) {
          if (id.endsWith(first)) {
            release()
          }
        },
      },
    },
  ]
}
