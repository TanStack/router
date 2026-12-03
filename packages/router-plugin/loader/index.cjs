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
/** The root compilers already told their rule has no implementation (once each). */
const warned = new WeakSet()

module.exports = function tanstackRouterLoader(source, inputMap, meta) {
  const callback = this.async()
  const compiler = this._compiler
  const root = compiler && (compiler.root ?? compiler)
  const registry = root && root.__tanstackRouterCompilers
  const options = this.getOptions ? this.getOptions() : {}
  const impl = registry && registry.get(options.instance)
  if (!impl) {
    // the rule in a compiler the plugin was not applied to (a configuration
    // that copies another compiler's rules): nothing is compiled, so say it
    // once (an instance of another compiler sharing this one's rules array
    // is that compiler's, and this compiler has its own)
    if (!registry && root && !warned.has(root)) {
      warned.add(root)
      this.emitWarning(
        new Error(
          '[tanstack-router] The router loader runs in a compiler the router plugin was not applied to (its rule was copied from another configuration): route modules are not code-split or hot-updated there. Add the router plugin to this compiler.',
        ),
      )
    }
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
