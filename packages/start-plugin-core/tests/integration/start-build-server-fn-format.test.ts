/**
 * The server fn ids and metadata a production build prints equal what `main`
 * printed for the golden app (SPEC J4.4 "Output formats";
 * `fixtures/server-fn-format-main`), on Vite and Rsbuild. Intended difference:
 * a server fn only other handlers call is not in the manifest (J4.2).
 */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../build-harness'
import { buildStart } from '../build-start'
import {
  extractServerFnFormat,
  goldenClientImports,
  goldenFiles,
  goldenGenerateFunctionId,
  literalValue,
  serverOnlyFunctionNames,
} from '../server-fn-format-golden'
import golden from './fixtures/server-fn-format-main/main-formats.json'
import type { ServerFnFormatRecord } from '../server-fn-format-golden'

const entry = `${Object.entries(goldenClientImports)
  .map(([from, names]) => `export { ${names.join(', ')} } from '${from}'`)
  .join('\n')}\n`

function jsFiles(dir: string): Array<string> {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.[cm]?js$/.test(e.name))
    .map((e) => readFileSync(path.join(e.parentPath, e.name), 'utf8'))
}

const serverOnlyNames = new Set(
  serverOnlyFunctionNames.map((name) =>
    name.replace(/_createServerFn_handler$/, ''),
  ),
)

function expected(
  bundler: 'vite' | 'rsbuild',
  mode: 'none' | 'custom',
): ServerFnFormatRecord {
  const main = golden.records[bundler][mode] as ServerFnFormatRecord
  const isServerOnly = (raw: string) => serverOnlyNames.has(literalValue(raw))
  return {
    manifest: main.manifest.filter(
      (e) => !serverOnlyFunctionNames.includes(literalValue(e.functionName)),
    ),
    meta: [
      ...main.meta.filter((m) => !isServerOnly(m.name)),
      ...(golden.records.rsbuild[mode] as ServerFnFormatRecord).meta.filter(
        (m) => isServerOnly(m.name),
      ),
    ].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1,
    ),
    clientIds: main.clientIds,
  }
}

describe.each(startBundlers)('%s build', (bundler) => {
  test.each(['none', 'custom'] as const)(
    "prints main's server-fn ids and metadata (generator: %s)",
    async (mode) => {
      const build = await buildStart({
        bundler,
        files: { ...goldenFiles, 'src/entry.ts': entry },
        entry: 'src/entry.ts',
        minify: false,
        start:
          mode === 'custom'
            ? { serverFns: { generateFunctionId: goldenGenerateFunctionId } }
            : {},
      })
      expect(
        extractServerFnFormat(
          jsFiles(build.ssr.outDir),
          jsFiles(build.client.outDir),
        ),
      ).toEqual(expected(bundler, mode))
    },
  )
})
