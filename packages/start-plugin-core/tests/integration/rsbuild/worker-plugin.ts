import type { Rspack } from '@rsbuild/core'

export interface WorkerPluginOptions {
  name?: string
  entry?: string
  /** What the plugin does with its child compilation's warnings. */
  handOver?: 'as they are' | 'reworded' | false
  at?: 'make' | 'done'
  /** A tap of the child's `finishMake` throws, and the plugin goes on without the worker. */
  aborted?: boolean
}

/** An app's Rspack plugin building a worker in a child compiler, as worker plugins do. */
export function workerPluginOf(options: WorkerPluginOptions = {}) {
  const {
    name = 'worker',
    entry = './src/worker.ts',
    handOver = false,
    at = 'make',
    aborted = false,
  } = options
  const run = (compiler: Rspack.Compiler, compilation: Rspack.Compilation) => {
    const child = compilation.createChildCompiler(
      `app-${name}`,
      { filename: `${name}.js`, chunkFilename: `${name}-[name].js` },
      [
        new compiler.rspack.EntryPlugin(compiler.context, entry, { name }),
        new compiler.rspack.webworker.WebWorkerTemplatePlugin(),
      ],
    )
    if (aborted) {
      child.hooks.finishMake.tap({ name: `app:${name}`, stage: -100 }, () => {
        throw new Error('WORKER_ABORTED')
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
        const warnings = built?.warnings ?? []
        if (handOver === 'as they are') {
          compilation.warnings.push(...warnings)
        } else if (handOver === 'reworded') {
          for (const warning of warnings) {
            compilation.warnings.push(
              new compiler.rspack.WebpackError(`worker: ${warning.message}`),
            )
          }
        }
        resolve()
      })
    })
  }
  return {
    apply(compiler: Rspack.Compiler) {
      if (at === 'make') {
        compiler.hooks.make.tapPromise(`app:${name}`, (compilation) =>
          run(compiler, compilation),
        )
      } else {
        compiler.hooks.done.tapPromise(`app:${name}`, (stats) =>
          run(compiler, stats.compilation),
        )
      }
    },
  }
}

export const workerPlugin = workerPluginOf()
