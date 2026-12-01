import type { Rspack } from '@rsbuild/core'

export interface WorkerPluginOptions {
  name?: string
  entry?: string
  /** What the plugin does with its child compilation's warnings and errors. */
  handOver?: 'as they are' | 'reworded' | 'joined' | false
  /** When it hands them over: in `runAsChild`'s callback (default), or in a tap of the child's `afterSeal`. */
  handOverAt?: 'callback' | 'afterSeal'
  at?: 'make' | 'done'
  /** The stage of the `done` tap (`at: 'done'`). */
  doneStage?: number
  /** A tap of the child's `finishMake` throws, and the plugin goes on without the worker. */
  aborted?: boolean
  /** Told whether the child compilation failed, as the plugin sees it in `runAsChild`'s callback. */
  onChildDone?: (failed: boolean) => void
  /** Workers the plugin builds after this one, one at a time in the same hook (by name, from `./src/<name>.ts`). */
  then?: Array<string>
}

/** An app's Rspack plugin building a worker in a child compiler, as worker plugins do. */
export function workerPluginOf(options: WorkerPluginOptions = {}) {
  const {
    name = 'worker',
    entry = './src/worker.ts',
    handOver = false,
    handOverAt = 'callback',
    at = 'make',
    doneStage = 0,
    aborted = false,
    onChildDone,
    then = [],
  } = options
  const runOne = (
    compiler: Rspack.Compiler,
    compilation: Rspack.Compilation,
    name: string,
    entry: string,
  ) => {
    const child = compilation.createChildCompiler(
      `app-${name}`,
      { filename: `${name}.js`, chunkFilename: `${name}-[name].js` },
      [
        new compiler.rspack.EntryPlugin(compiler.context, entry, { name }),
        new compiler.rspack.webworker.WebWorkerTemplatePlugin(),
      ],
    )
    const handOverFrom = (built: Rspack.Compilation) => {
      for (const kind of ['warnings', 'errors'] as const) {
        const reported = built[kind]
        if (handOver === 'as they are') {
          compilation[kind].push(...reported)
        } else if (handOver === 'joined') {
          if (reported.length > 0) {
            compilation[kind].push(
              new compiler.rspack.WebpackError(
                `worker: ${reported.map((one) => one.message).join('\n')}`,
              ),
            )
          }
        } else if (handOver === 'reworded') {
          for (const one of reported) {
            compilation[kind].push(
              new compiler.rspack.WebpackError(`worker: ${one.message}`),
            )
          }
        }
      }
    }
    if (aborted) {
      child.hooks.finishMake.tap({ name: `app:${name}`, stage: -100 }, () => {
        throw new Error('WORKER_ABORTED')
      })
    }
    if (handOverAt === 'afterSeal') {
      child.hooks.thisCompilation.tap(`app:${name}`, (built) => {
        built.hooks.afterSeal.tap(`app:${name}`, () => handOverFrom(built))
      })
    }
    return new Promise<void>((resolve, reject) => {
      child.runAsChild((error, _entries, built) => {
        if (error && aborted) {
          resolve()
          return
        }
        if (error) {
          reject(error)
          return
        }
        onChildDone?.(built!.getStats().hasErrors())
        if (handOverAt === 'callback') {
          handOverFrom(built!)
        }
        resolve()
      })
    })
  }
  const run = async (
    compiler: Rspack.Compiler,
    compilation: Rspack.Compilation,
  ) => {
    await runOne(compiler, compilation, name, entry)
    for (const next of then) {
      await runOne(compiler, compilation, next, `./src/${next}.ts`)
    }
  }
  return {
    apply(compiler: Rspack.Compiler) {
      if (at === 'make') {
        compiler.hooks.make.tapPromise(`app:${name}`, (compilation) =>
          run(compiler, compilation),
        )
      } else {
        compiler.hooks.done.tapPromise(
          { name: `app:${name}`, stage: doneStage },
          (stats) => run(compiler, stats.compilation),
        )
      }
    },
  }
}

export const workerPlugin = workerPluginOf()
