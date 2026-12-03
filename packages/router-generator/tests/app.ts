/** Apps in temporary directories, configured and generated like the bundler plugins and the CLI do. */
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { Generator, getConfig } from '../src'
import { recordInputs } from './consumer-inputs'
import type { Config } from '../src'

export async function createApp(dir: string, files: Record<string, string>) {
  const root = await mkdtemp(path.join(dir, 'tsr-app-'))
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  recordInputs(root, files)
  return root
}

/** The config of the app at `root`, read like the bundler plugins do. */
export function configOf(root: string, inlineConfig: Partial<Config> = {}) {
  const config = getConfig(
    {
      disableLogging: true,
      tmpDir: path.join(root, '.tanstack/tmp'),
      ...inlineConfig,
    },
    root,
  )
  recordInputs(root, {}, config.target)
  return config
}

export async function generate(
  root: string,
  inlineConfig: Partial<Config> = {},
) {
  const config = configOf(root, inlineConfig)
  await new Generator({ config, root }).run()
  return config
}

export function read(root: string, file: string) {
  return readFile(path.join(root, file), 'utf8')
}

let saves = 0

/** Writes an app file with a later mtime than any before; returns its absolute path. */
export async function save(root: string, file: string, content: string) {
  const filePath = path.join(root, file)
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, content)
  const savedAt = new Date(Date.now() + 10_000 + ++saves * 1000)
  await utimes(filePath, savedAt, savedAt)
  recordInputs(root, { [file]: content })
  return filePath
}

/**
 * `save` through a temporary file renamed over `file`, as editors save: a
 * run that other events start meanwhile reads the old or the new content,
 * never a half-written file.
 */
export async function saveByRename(
  root: string,
  file: string,
  content: string,
) {
  const filePath = path.join(root, file)
  await rename(await save(root, `${file}.saving`, content), filePath)
  recordInputs(root, { [file]: content })
  return filePath
}

export function appWithRoutes(dir: string, files: Array<string>) {
  return createApp(dir, {
    'src/routes/__root.tsx': rootRoute(),
    ...Object.fromEntries(
      files.map((file) => [`src/routes/${file}`, fileRoute('/wrong')]),
    ),
  })
}

export async function linked(
  root: string,
  link: string,
  target: string,
  text: string,
  linkText = path.join(root, target),
) {
  await mkdir(path.dirname(path.join(root, target)), { recursive: true })
  await writeFile(path.join(root, target), text)
  await mkdir(path.dirname(path.join(root, link)), { recursive: true })
  await symlink(linkText, path.join(root, link))
}

export function rootRoute(target: Config['target'] = 'react') {
  return `import { createRootRoute } from '@tanstack/${target}-router'

export const Route = createRootRoute()
`
}

export function fileRoute(
  id: string,
  options = '{}',
  target: Config['target'] = 'react',
) {
  return `import { createFileRoute } from '@tanstack/${target}-router'

export const Route = createFileRoute('${id}')(${options})
`
}

export function lazyFileRoute(
  id: string,
  options = '{}',
  target: Config['target'] = 'react',
) {
  return `import { createLazyFileRoute } from '@tanstack/${target}-router'

export const Route = createLazyFileRoute('${id}')(${options})
`
}
