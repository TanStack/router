// Compiles a package's published declarations the way a user's project sees
// them: `skipLibCheck: false`, no tsconfig `paths`, dependencies resolved
// through `node_modules` to their published `dist`.
//
// Run it from the package directory, after the build:
//   node ../../scripts/check-published-types.mjs
//
// With `skipLibCheck: true`, which most apps use, a broken reference in a
// published `.d.ts` silently becomes `any`. This check makes it visible.

import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const require = createRequire(import.meta.url)

// Module specifiers that cannot resolve in published declarations by design,
// because a bundler provides them at build time. Name each one per package.
const unresolvableByDesign = {
  '@tanstack/react-start-rsc': [
    'virtual:tanstack-rsc-runtime',
    '#tanstack-start-server-fn-resolver',
  ],
}

const declarationFile = /\.d\.[cm]?ts$/
const cannotFindModule = new Set([2307, 2792])

export function checkPublishedTypes(packageDir, options = {}) {
  packageDir = fs.realpathSync(packageDir)
  const pkg = JSON.parse(
    fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8'),
  )
  const allowed = new Set(
    options.unresolvableByDesign ?? unresolvableByDesign[pkg.name] ?? [],
  )
  const distDir = path.join(packageDir, 'dist')
  const compilerOptions = createCompilerOptions(packageDir)
  const problems = []
  const trees = []
  const usedAllowances = new Set()

  for (const tree of findTrees(distDir)) {
    const rootNames = walk(tree.dir).filter((file) =>
      declarationFile.test(file),
    )
    const program = ts.createProgram({ rootNames, options: compilerOptions })
    const ownFiles = program
      .getSourceFiles()
      .filter((sf) => isOwnFile(packageDir, sf.fileName))
    trees.push({ name: tree.name, files: ownFiles.length })

    const diagnostics = [
      ...program.getOptionsDiagnostics(),
      ...program.getGlobalDiagnostics(),
      ...ownFiles.flatMap((sf) => [
        ...program.getSyntacticDiagnostics(sf),
        ...program.getSemanticDiagnostics(sf),
      ]),
    ]
    for (const diagnostic of diagnostics) {
      const specifier = unresolvedSpecifier(diagnostic)
      if (specifier !== undefined && allowed.has(specifier)) {
        usedAllowances.add(specifier)
        continue
      }
      problems.push(fromDiagnostic(packageDir, tree.name, diagnostic))
    }

    for (const sf of ownFiles) {
      for (const { specifier, pos } of moduleSpecifiers(sf)) {
        const reason = specifierProblem(distDir, sf.fileName, specifier)
        if (reason) {
          problems.push({
            tree: tree.name,
            ...location(packageDir, sf, pos),
            code: 'specifier',
            message: `'${specifier}' ${reason}`,
          })
        }
      }
    }
  }

  for (const specifier of allowed) {
    if (!usedAllowances.has(specifier)) {
      problems.push({
        tree: '-',
        file: path.relative(packageDir, fileURLToPath(import.meta.url)),
        line: '-',
        code: 'allowance',
        message: `'${specifier}' is allowed to stay unresolved, but no declaration imports it. Remove it from the list.`,
      })
    }
  }

  return { name: pkg.name, trees, problems }
}

function createCompilerOptions(packageDir) {
  // Only the JSX settings come from the package's tsconfig. Everything else is
  // fixed, so that `paths`, `customConditions` and other repository-only
  // settings never change how the published declarations resolve.
  const jsx = {}
  const configPath = path.join(packageDir, 'tsconfig.json')
  if (fs.existsSync(configPath)) {
    const { config } = ts.readConfigFile(configPath, ts.sys.readFile)
    const { options } = ts.parseJsonConfigFileContent(
      config,
      ts.sys,
      packageDir,
    )
    jsx.jsx = options.jsx
    jsx.jsxImportSource = options.jsxImportSource
  }
  return {
    ...jsx,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: [
      'lib.esnext.d.ts',
      'lib.dom.d.ts',
      'lib.dom.iterable.d.ts',
      'lib.dom.asynciterable.d.ts',
    ],
    types: ['node'],
    typeRoots: [
      path.dirname(path.dirname(require.resolve('@types/node/package.json'))),
    ],
    strict: true,
    skipLibCheck: false,
    noEmit: true,
  }
}

// One program per declaration tree (`dist/esm`, `dist/cjs`, `dist/source`,
// ...). The trees repeat the same `declare global` blocks, so a program that
// mixes them reports conflicts that no user sees.
function findTrees(distDir) {
  if (!fs.existsSync(distDir)) {
    return []
  }
  return fs
    .readdirSync(distDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, dir: path.join(distDir, entry.name) }))
    .filter((tree) => walk(tree.dir).some((f) => declarationFile.test(f)))
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
}

// A file belongs to the package under test when it sits in the package
// directory and not in a `node_modules` folder. Workspace dependencies resolve
// to their real path in another package directory, so their diagnostics are
// left to that package's own run, and third-party declarations are ignored.
function isOwnFile(packageDir, fileName) {
  const relative = path.relative(packageDir, fileName)
  return (
    !relative.startsWith('..') &&
    !path.isAbsolute(relative) &&
    !relative.split(path.sep).includes('node_modules')
  )
}

function unresolvedSpecifier(diagnostic) {
  if (!diagnostic.file || !cannotFindModule.has(diagnostic.code)) {
    return undefined
  }
  const text = diagnostic.file.text.slice(
    diagnostic.start,
    diagnostic.start + diagnostic.length,
  )
  return /^(['"])(.*)\1$/.exec(text)?.[2]
}

function moduleSpecifiers(sf) {
  const found = []
  const add = (node) => {
    if (node && ts.isStringLiteralLike(node)) {
      found.push({ specifier: node.text, pos: node.getStart(sf) })
    }
  }
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier)
    } else if (ts.isImportTypeNode(node)) {
      add(
        ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined,
      )
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression)
    } else if (ts.isModuleDeclaration(node)) {
      add(node.name)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  for (const ref of [...sf.referencedFiles, ...sf.typeReferenceDirectives]) {
    found.push({ specifier: ref.fileName, pos: ref.pos })
  }
  return found
}

function specifierProblem(distDir, fileName, specifier) {
  if (specifier.includes('dist-ts')) {
    return 'points into a dist-ts declaration set, which is not published'
  }
  if (specifier.startsWith('.')) {
    const target = path.resolve(path.dirname(fileName), specifier)
    if (path.relative(distDir, target).startsWith('..')) {
      return "resolves outside the package's dist"
    }
  }
  return undefined
}

function fromDiagnostic(packageDir, tree, diagnostic) {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
  if (!diagnostic.file) {
    return {
      tree,
      file: '(global)',
      line: '-',
      code: `TS${diagnostic.code}`,
      message,
    }
  }
  return {
    tree,
    ...location(packageDir, diagnostic.file, diagnostic.start),
    code: `TS${diagnostic.code}`,
    message,
  }
}

function location(packageDir, sf, pos) {
  const { line, character } = sf.getLineAndCharacterOfPosition(pos)
  return {
    file: path.relative(packageDir, sf.fileName),
    line: `${line + 1}:${character + 1}`,
  }
}

function formatResult({ name, trees, problems }, seconds) {
  const summary = trees.map((t) => `${t.name} ${t.files}`).join(', ')
  if (problems.length === 0) {
    return `${name}: published declarations OK (${summary} files, ${seconds}s)`
  }
  const lines = problems.map(
    (p) =>
      `  [${p.tree}] ${p.file}:${p.line} ${p.code}: ${p.message.replaceAll('\n', '\n      ')}`,
  )
  return [
    `${name}: ${problems.length} problem(s) in the published declarations (${summary} files)`,
    ...lines,
  ].join('\n')
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const start = performance.now()
  const result = checkPublishedTypes(process.cwd())
  const seconds = ((performance.now() - start) / 1000).toFixed(1)
  if (result.trees.length === 0) {
    console.error(
      `${result.name}: no declaration files under dist. Build first.`,
    )
    process.exit(1)
  }
  const output = formatResult(result, seconds)
  if (result.problems.length > 0) {
    console.error(output)
    process.exit(1)
  }
  console.log(output)
}
