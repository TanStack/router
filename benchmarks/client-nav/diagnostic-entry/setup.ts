import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setImmediate as tick } from 'node:timers/promises'
import { Script } from 'node:vm'
import { JSDOM, VirtualConsole } from 'jsdom'

export function setup(name: string, endpoint: string) {
  const html = readFileSync(resolve(import.meta.dirname, 'ssr.html'), 'utf8')
  const bundle = new Script(
    readFileSync(resolve(import.meta.dirname, name + '.js'), 'utf8'),
    { filename: name + '.js' },
  )
  let current
  async function before() {
    assert.ok(!current)
    const errors = []
    const virtualConsole = new VirtualConsole()
    virtualConsole.on('error', (...args) =>
      errors.push(args.map(String).join(' ')),
    )
    const dom = new JSDOM(html, {
      url: 'http://localhost/',
      runScripts: 'outside-only',
      virtualConsole,
    })
    const w = dom.window
    const doc = w.document
    const done = Promise.withResolvers<void>()
    const shellReady = Promise.withResolvers<void>()
    const ready = Promise.withResolvers<void>()
    const callbacks = new Set()
    const state = {
      factory: 0,
      cleanup: 0,
      jobs: 0,
      id: {},
      errors,
      standalone: name !== 'StartClient',
      click: { shell: 0, leaf: 0 },
      render: { shell: 0, leaf: 0 },
      effect: { shell: 0, leaf: 0 },
      ready: done.resolve,
      step() {},
      fail(error) {
        errors.push(String(error))
        shellReady.resolve()
        ready.resolve()
        done.resolve()
      },
    }
    virtualConsole.on('jsdomError', state.fail)
    Object.assign(w, {
      state,
      TextEncoder,
      TextDecoder,
      ReadableStream,
      WritableStream,
      TransformStream,
      Request,
      Response,
      Headers,
      structuredClone,
      ByteLengthQueuingStrategy,
      CountQueuingStrategy,
      setImmediate(fn, ...args) {
        const handle = setImmediate(() => {
          callbacks.delete(handle)
          state.jobs++
          fn(...args)
        })
        callbacks.add(handle)
        return handle
      },
      clearImmediate(handle) {
        callbacks.delete(handle)
        clearImmediate(handle)
      },
      scrollTo() {},
      fetch() {
        throw Error('Unexpected request')
      },
    })
    // Hold React's yield clock constant for the same work under simulation.
    w.performance.now = () => 1000
    w.HTMLElement.prototype.scrollIntoView = () => {}
    if (doc.readyState !== 'complete') {
      await new Promise<void>((r) =>
        w.addEventListener('load', () => r(), { once: true }),
      )
    }
    const context = dom.getInternalVMContext()
    let executing
    Object.defineProperty(doc, 'currentScript', {
      get: () => executing,
      configurable: true,
    })
    for (const script of [...doc.scripts]) {
      executing = script
      new Script(script.textContent).runInContext(context)
    }
    executing = null
    assert.ok(w.$_TSR?.router)
    const original = w.$_TSR.h
    w.$_TSR.h = function () {
      state.cleanup++
      original.call(this)
    }
    bundle.runInContext(context)
    assert.equal(state.factory, 0)
    assert.equal(state.cleanup, 0)
    const shell = doc.getElementById('shell')
    const leaf = doc.getElementById('leaf')
    assert.equal(leaf.textContent, 'Restored 4')
    state.check = (id) => {
      const button = id === 'shell' ? shell : leaf
      button.click()
      if (state.click[id] !== 1) {
        state.fail(Error(`missing ${id} event`))
        return
      }
      if (id === 'shell') {
        shellReady.resolve()
      }
      if (state.click.shell && state.click.leaf) {
        ready.resolve()
      }
    }
    current = {
      timeout: setTimeout(() => state.fail(Error('hydration timeout')), 60_000),
      w,
      dom,
      doc,
      done,
      callbacks,
      state,
      shell,
      leaf,
      shellReady,
      ready,
    }
  }
  async function settle() {
    const { done, ready, callbacks } = current
    await ready.promise
    await done.promise
    for (let i = 0; callbacks.size && i < 20; i++) {
      await tick()
    }
    if (callbacks.size) {
      throw Error('pending scheduler callbacks')
    }
  }
  async function run() {
    const { w, state } = current
    const start = w.Entry.run()
    if (start) {
      start.catch(state.fail)
    }
    if (endpoint === 'shell') {
      await current.shellReady.promise
      if (state.click.leaf !== 0) {
        throw Error('leaf preceded shell')
      }
    } else {
      await settle()
    }
    return state.click.shell
  }
  async function after() {
    const { state, doc, shell, leaf, callbacks, dom } = current
    try {
      await settle()
      assert.deepEqual(state.errors, [])
      assert.equal(state.factory, 1)
      assert.equal(state.cleanup, 1)
      assert.equal(doc.getElementById('shell'), shell)
      assert.equal(doc.getElementById('leaf'), leaf)
      assert.equal(state.id.shell, shell.dataset.id)
      assert.equal(state.id.leaf, leaf.dataset.id)
      assert.equal(leaf.textContent, 'Restored 4')
      assert.equal(state.router.state.matches.length, 2)
      assert.equal(state.router.state.matches[1].context.id, 4)
      assert.equal(state.router.state.matches[1].loaderData, 'Restored 4')
      assert.deepEqual(state.click, { shell: 1, leaf: 1 })
      assert.deepEqual(state.effect, { shell: 1, leaf: 1 })
      assert.deepEqual(state.render, { shell: 1, leaf: 1 })
    } finally {
      clearTimeout(current.timeout)
      state.root?.unmount()
      state.router?.history.destroy()
      for (const handle of callbacks) {
        clearImmediate(handle)
      }
      dom.window.close()
      current = undefined
    }
  }
  return { before, run, after }
}
