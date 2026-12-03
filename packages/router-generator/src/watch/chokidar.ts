import { isUnder } from '../utils'
import type { FileEvent, FileEventType } from '../generator'

export interface RouteFileWatcher {
  /**
   * Resolves `true` once the watcher has scanned its targets, or `false`
   * when it was closed first (a closed watcher never scans).
   */
  ready: Promise<boolean>
  /**
   * Watches the targets as the generator's last run left them (the
   * `physical()` mounts its scan listed or was to list, the config it
   * read), and stops watching those it no longer has: after every run, the
   * first one included.
   */
  refresh: () => void
  close: () => Promise<void>
}

const eventTypes: Record<string, FileEventType | undefined> = {
  add: 'create',
  change: 'update',
  unlink: 'delete',
}

/**
 * One file watcher for a generator (bundlers whose own watcher reports only
 * the files of the bundle: Rspack, webpack, the CLI). It watches every
 * root the routes come from (the routes directory, `physical()` mounts),
 * the route tree and the virtual route config file for created, changed and
 * deleted files, and follows the targets as the config changes (SPEC
 * J1.10): the owner of the runs calls `refresh` after each one. Each event
 * goes to `onEvent`. A target `refresh` adds reports its files as created
 * once it is watched: one created since the scan that found the target is
 * not lost (the files present when the watcher starts are the first run's).
 * `onError` gets each error of the watcher (a path it cannot watch: the
 * watcher keeps the others, and watches again what it can), which would
 * otherwise end the process.
 */
export async function watchRouteFiles(
  targets: () => { directories: Array<string>; files: Array<string> },
  onEvent: (event: FileEvent) => void,
  onError: (error: unknown) => void,
): Promise<RouteFileWatcher> {
  const chokidar = await import('chokidar')
  const current = () => {
    const { directories, files } = targets()
    return new Set([...directories, ...files])
  }
  let watched = current()
  const watcher = chokidar.watch([...watched])
  watcher.on('error', onError)
  let isReady = false
  let closedFirst = () => {}
  const ready = new Promise<boolean>((resolve) => {
    watcher.once('ready', () => {
      isReady = true
      resolve(true)
    })
    closedFirst = () => resolve(false)
  })

  watcher.on('all', (event, file) => {
    const type = eventTypes[event]
    if (!type || !isReady) {
      return
    }
    onEvent({ type, path: file })
  })

  return {
    ready,
    refresh() {
      const next = current()
      const added = [...next].filter((target) => !watched.has(target))
      // (a path nested with a kept one stays: unwatching a directory
      // ignores everything under it, and what is under a kept directory is
      // watched through it)
      const removed = [...watched].filter(
        (target) =>
          !next.has(target) &&
          ![...next].some(
            (kept) => isUnder(target, kept) || isUnder(kept, target),
          ),
      )
      watched = next
      if (removed.length) {
        watcher.unwatch(removed)
      }
      if (added.length) {
        watcher.add(added)
      }
    },
    close: () => {
      closedFirst()
      return watcher.close()
    },
  }
}
