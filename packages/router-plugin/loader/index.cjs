'use strict'

/**
 * The webpack / Rspack loader of @tanstack/router-plugin. It is a static
 * file so that the bundler can load it by path; the implementation lives on
 * the compiler, installed by the plugin's `apply` (one per plugin instance).
 * A child compiler (`compilation.createChildCompiler`: worker and
 * service-worker plugins) takes the rule but is a compiler of its own: the
 * implementation is the root compiler's.
 * Raw: its rule matches every JavaScript file, and a module that is no
 * route goes on as the bytes it came as (`source` is a Buffer), with the
 * metadata an earlier loader handed on (`meta`).
 */
module.exports = function tanstackRouterLoader(source, inputMap, meta) {
  const callback = this.async()
  const compiler = this._compiler
  const registry =
    compiler && (compiler.root ?? compiler).__tanstackRouterCompilers
  const options = this.getOptions ? this.getOptions() : {}
  const impl = registry && registry.get(options.instance)
  if (!impl) {
    callback(null, source, inputMap, meta)
    return
  }
  impl(this, source, inputMap).then(
    (result) =>
      callback(
        null,
        result.code,
        result.map,
        result.code === source ? meta : undefined,
      ),
    (error) => callback(error),
  )
}

module.exports.raw = true
