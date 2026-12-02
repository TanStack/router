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
  /** A tap of the first worker's child `finishMake` throws, and the plugin goes on without that worker. */
  aborted?: boolean
  /** With `aborted`: the plugin then runs the same child compiler again, its entry `./src/<retry>.ts` (no tap throws). */
  retry?: string
  /** Told whether the child compilation failed, as the plugin sees it in `runAsChild`'s callback. */
  onChildDone?: (failed: boolean) => void
  /** How many times the plugin runs the worker's child compiler (`runAsChild`), one run after the other. */
  runs?: number
  /** An error of the plugin's own, without a module, that a tap of the child's `seal` adds before any other. */
  foreignError?: string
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
    retry,
    onChildDone,
    runs = 1,
    foreignError,
    then = [],
  } = options
  const runOne = async (
    compiler: Rspack.Compiler,
    compilation: Rspack.Compilation,
    name: string,
    entry: string,
    aborted: boolean,
    retry?: string,
  ) => {
    let retrying = false
    const child = compilation.createChildCompiler(
      `app-${name}`,
      { filename: `${name}.js`, chunkFilename: `${name}-[name].js` },
      [
        retry === undefined
          ? new compiler.rspack.EntryPlugin(compiler.context, entry, { name })
          : new compiler.rspack.DynamicEntryPlugin(compiler.context, () =>
              Promise.resolve({
                [name]: { import: [retrying ? `./src/${retry}.ts` : entry] },
              }),
            ),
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
        if (!retrying) {
          throw new Error('WORKER_ABORTED')
        }
      })
    }
    if (foreignError !== undefined) {
      child.hooks.thisCompilation.tap(`app:${name}`, (built) => {
        built.hooks.seal.tap({ name: `app:${name}`, stage: -10000 }, () => {
          built.errors.push(new compiler.rspack.WebpackError(foreignError))
        })
      })
    }
    if (handOverAt === 'afterSeal') {
      child.hooks.thisCompilation.tap(`app:${name}`, (built) => {
        built.hooks.afterSeal.tap(`app:${name}`, () => handOverFrom(built))
      })
    }
    const runChild = () =>
      new Promise<void>((resolve, reject) => {
        child.runAsChild((error, _entries, built) => {
          if (error && aborted && !retrying) {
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
    for (let run = 0; run < runs; run++) {
      await runChild()
    }
    if (retry !== undefined) {
      retrying = true
      await runChild()
    }
  }
  const run = async (
    compiler: Rspack.Compiler,
    compilation: Rspack.Compilation,
  ) => {
    await runOne(compiler, compilation, name, entry, aborted, retry)
    for (const next of then) {
      await runOne(compiler, compilation, next, `./src/${next}.ts`, false)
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
