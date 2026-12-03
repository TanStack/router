import path from 'node:path'
import crypto from 'node:crypto'
import * as fsp from 'node:fs/promises'

/** A file `AtomicPublisher.write` replaced. */
export interface WrittenFile {
  readonly destination: string
  readonly file: string
}

/** A route file changed on disk between our read and our write. */
export class ConcurrentEditError extends Error {
  constructor(readonly file: string) {
    super(`File ${file} was modified by another process during processing.`)
  }
}

function isErrorCode(error: unknown, code: string) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as NodeJS.ErrnoException).code === code
  )
}

/** Reads a file; null when it does not exist. */
export async function readIfExists(file: string): Promise<string | null> {
  try {
    return await fsp.readFile(file, 'utf8')
  } catch (error) {
    if (isErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  }
}

/**
 * The file a link at `file` names (every link resolved); `file` itself when
 * it is no link (its directories' links resolve in the rename) or names
 * nothing. Only links are resolved: the native real path of a plain file can
 * fail or differ on some Windows drives.
 */
async function realPathOf(file: string) {
  const stat = await fsp.lstat(file).catch((error: unknown) => {
    if (isErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  })
  if (!stat?.isSymbolicLink()) {
    return file
  }
  try {
    return await fsp.realpath(file)
  } catch (error) {
    if (isErrorCode(error, 'ENOENT')) {
      return file
    }
    throw error
  }
}

/**
 * Atomic file replacement (SPEC J1.6, J1.16): the content is written to a
 * temporary file, which is renamed over the destination, so a reader sees
 * the old or the new file, never a part. The destination is the file's real
 * path: a symlinked route file keeps its link, and the file it names gets
 * the content, keeping its mode and owner (unless the caller asks for a file
 * of its own: `write`'s `ownFile`, as the route tree always does). Temporary files go to
 * `tmpDir`; when a rename from there crosses devices (EXDEV), the temporary
 * file is written beside the real destination instead (a dot file, which the
 * route scan skips), for that directory from then on.
 */
export class AtomicPublisher {
  private readonly session = crypto.randomBytes(4).toString('hex')
  /** Numbers the temporary files: writes in flight never share one. */
  private writes = 0
  private tmpDirReady: Promise<unknown> | undefined
  /** Destination directories whose renames from `tmpDir` cross devices. */
  private readonly besideDestination = new Set<string>()

  constructor(private readonly tmpDir: string) {}

  /**
   * Replaces `destination` with `content`. With `expected`, the file must still
   * hold exactly that (null: must not exist) right before the rename, or a
   * `ConcurrentEditError` is thrown and nothing changes; without it, the
   * destination's directory is created when missing (a guarded write never
   * creates one: a directory deleted since the read stays deleted). With
   * `ownFile`, a link at `destination` is replaced by a file of its own
   * instead. Returns the file replaced: `destination` as the caller named
   * it, `file` the path renamed over (its real path when a link was kept).
   */
  async write(
    destination: string,
    content: string,
    expected?: string | null,
    ownFile = false,
  ): Promise<WrittenFile> {
    if (expected === undefined) {
      await fsp.mkdir(path.dirname(destination), { recursive: true })
    }
    const file = ownFile ? destination : await realPathOf(destination)
    await this.replace(file, content, expected)
    return { destination, file }
  }

  private async replace(
    file: string,
    content: string,
    expected: string | null | undefined,
  ) {
    const dir = path.dirname(file)
    if (this.besideDestination.has(dir)) {
      await this.writeVia(this.besideName(file), file, content, expected)
      return
    }
    // a failed creation is tried again by the next write (the obstacle, a
    // file in its place or a read-only parent, may be gone by then)
    this.tmpDirReady ??= fsp
      .mkdir(this.tmpDir, { recursive: true })
      .catch((error: unknown) => {
        this.tmpDirReady = undefined
        throw error
      })
    await this.tmpDirReady
    try {
      await this.writeViaTmpDir(file, content, expected)
    } catch (error) {
      if (!isErrorCode(error, 'EXDEV')) {
        throw error
      }
      this.besideDestination.add(dir)
      await this.writeVia(this.besideName(file), file, content, expected)
    }
  }

  /**
   * Through a temporary file in `tmpDir`. The directory can be deleted under
   * a running session (`git stash -u` or `git clean -fd` where `.tanstack/` is
   * not ignored, `rm -rf .tanstack`): on ENOENT, the directory is created
   * again and the write tried once more.
   */
  private async writeViaTmpDir(
    file: string,
    content: string,
    expected: string | null | undefined,
  ) {
    const temporary = () =>
      path.join(this.tmpDir, `${this.session}-${this.writes++}`)
    try {
      await this.writeVia(temporary(), file, content, expected)
    } catch (error) {
      if (!isErrorCode(error, 'ENOENT')) {
        throw error
      }
      await fsp.mkdir(this.tmpDir, { recursive: true })
      await this.writeVia(temporary(), file, content, expected)
    }
  }

  private besideName(file: string) {
    return path.join(
      path.dirname(file),
      `.${path.basename(file)}.${this.session}-${this.writes++}.tmp`,
    )
  }

  private async writeVia(
    temporary: string,
    file: string,
    content: string,
    expected: string | null | undefined,
  ) {
    try {
      await fsp.writeFile(temporary, content)
      const current = await fsp.stat(file).catch((error: unknown) => {
        if (isErrorCode(error, 'ENOENT')) {
          return null
        }
        throw error
      })
      if (current) {
        // The replacement keeps the file's mode and owner
        const written = await fsp.stat(temporary)
        if (written.mode !== current.mode) {
          await fsp.chmod(temporary, current.mode)
        }
        if (written.uid !== current.uid || written.gid !== current.gid) {
          await fsp
            .chown(temporary, current.uid, current.gid)
            .catch((error: unknown) => {
              if (!isErrorCode(error, 'EPERM')) {
                throw error
              }
            })
        }
      }
      if (expected !== undefined) {
        // Right before the rename: an edit made meanwhile is not overwritten
        const now = await readIfExists(file)
        if (now !== expected) {
          throw new ConcurrentEditError(file)
        }
      }
      await fsp.rename(temporary, file)
    } catch (error) {
      await fsp.rm(temporary, { force: true }).catch(() => {})
      throw error
    }
  }
}
