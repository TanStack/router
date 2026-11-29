// Node's own `import()`, outside Vitest's module runner.
/** @param {string} specifier */
module.exports = (specifier) => import(specifier)
