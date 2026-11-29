/** Type-checks an app with the real TypeScript compiler and router types. */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'
import { linkDirectory } from '@tanstack/compiler-test-utils/app-directory'
import { runDirectory } from '@tanstack/compiler-test-utils/run-directory'

const nodeModules = path.resolve(import.meta.dirname, '../node_modules')

let previousProgram: ts.Program | undefined

/** Declarations outside the run directory, which no test writes, are parsed once. */
const sharedSourceFiles = new Map<string, ts.SourceFile | undefined>()

function compilerHost(options: ts.CompilerOptions) {
  const host = ts.createCompilerHost(options)
  const getSourceFile = host.getSourceFile
  const appFiles = runDirectory().replaceAll(path.sep, '/') + '/'
  host.getSourceFile = (fileName, languageVersion, ...rest) => {
    if (fileName.replaceAll(path.sep, '/').startsWith(appFiles)) {
      return getSourceFile(fileName, languageVersion, ...rest)
    }
    const version =
      typeof languageVersion === 'object'
        ? `${languageVersion.languageVersion}:${languageVersion.impliedNodeFormat}`
        : `${languageVersion}`
    const key = `${version}:${fileName}`
    if (!sharedSourceFiles.has(key)) {
      sharedSourceFiles.set(
        key,
        getSourceFile(fileName, languageVersion, ...rest),
      )
    }
    return sharedSourceFiles.get(key)
  }
  return host
}

function createProgram(
  rootNames: Array<string>,
  lib = ['lib.es2022.d.ts', 'lib.dom.d.ts'],
) {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    lib,
    types: [],
  }
  const program = ts.createProgram({
    rootNames,
    options,
    host: compilerHost(options),
    oldProgram: previousProgram,
  })
  previousProgram = program
  return program
}

function messageOf(diagnostic: ts.Diagnostic) {
  return ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
}

/** Writes `code` to `file` and returns the program's type errors as `<file>: <message>`. */
export async function typeErrorsOf(root: string, file: string, code: string) {
  await linkDirectory(nodeModules, path.join(root, 'node_modules')).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') {
        throw error
      }
    },
  )
  await writeFile(path.join(root, file), code)
  const program = createProgram([path.join(root, file)])
  return ts
    .getPreEmitDiagnostics(program)
    .map((diagnostic) =>
      diagnostic.file
        ? `${path.relative(root, diagnostic.file.fileName)}: ${messageOf(diagnostic)}`
        : messageOf(diagnostic),
    )
}

/** The type errors of each of `files` itself, checked in one program. */
export function typeErrorsOfModules(files: Array<string>, lib?: Array<string>) {
  const program = createProgram(files, lib)
  const errors = new Map<string, Array<string>>()
  for (const file of files) {
    const sourceFile = program.getSourceFile(file)
    errors.set(
      file,
      sourceFile
        ? [
            ...program.getSyntacticDiagnostics(sourceFile),
            ...program.getSemanticDiagnostics(sourceFile),
          ].map(messageOf)
        : ['not found'],
    )
  }
  return errors
}

export const typeAssertions = `type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
type Expect<T extends true> = T
`
