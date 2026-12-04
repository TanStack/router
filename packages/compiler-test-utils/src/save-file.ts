/**
 * Saves app files atomically, as editors do: a temp file in the app's saving
 * directory (outside the app, same filesystem) renamed over the target. A
 * plain `writeFile` can be seen empty by a watcher, and chokidar then drops
 * the write that follows.
 */
import { mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

let saved = 0

/** The directory of the temporary files of the app at `root`. */
export function savingDirectory(root: string) {
  return `${root}.saving`
}

/** Saves `code` as the file `file` of the app at `root` (absolute paths). */
export async function saveAppFile(root: string, file: string, code: string) {
  const temporaryDirectory = savingDirectory(root)
  await mkdir(temporaryDirectory, { recursive: true })
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = path.join(
    temporaryDirectory,
    `${process.pid}-${++saved}-${path.basename(file)}`,
  )
  await writeFile(temporary, code)
  await rename(temporary, file)
}
