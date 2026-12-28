import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { JSDOM, VirtualConsole } from 'jsdom'
import {
  clientUrl,
  hashLinkCount,
  initialSelection,
  ordinaryLinkCount,
  readers,
} from './fixture'
import { settleHydration } from './settle'
import type { DOMWindow } from 'jsdom'
import type { FixtureArtifact, Update, Workload } from './fixture'
import type * as Client from './src/client'

type ClientApp = typeof Client
const turn = () => new Promise<void>((resolve) => setImmediate(resolve))
// jsdom queues DOMContentLoaded and load as separate tasks after parsing.
const documentLoaded = (window: DOMWindow) =>
  new Promise<void>((resolve) => {
    if (window.document.readyState === 'complete') {
      resolve()
      return
    }
    window.addEventListener('load', () => resolve(), { once: true })
  })

// React's scheduler ends a time slice once performance.now() has advanced 5 ms.
// Under CodSpeed's CPU simulation the wall clock advances much further per
// instruction, by a runner-dependent factor, so real time turned identical
// samples into different numbers of yields, scheduler tasks and event-loop
// turns. With a frozen clock React yields only to paint after a commit, as on
// a fast host. 1 s is past React's initial 300 ms fallback throttle. Only the
// window's performance clock is pinned: Date.now(), which the Router uses for
// match timestamps, is unchanged.
const schedulerTime = 1_000

// Simulation measures one invocation. Keep every click the first display
// change on its own hydrated tree, rather than warming one tree with toggles.
export const renderSamples = 5

export function setupRender(options: Parameters<typeof setup>[0]) {
  const samples = Array.from({ length: renderSamples }, () =>
    setup({ ...options, update: 'render' }),
  )

  async function each(step: 'before' | 'run') {
    try {
      for (const sample of samples) {
        await sample[step]()
      }
    } catch (error) {
      await Promise.all(samples.map((sample) => sample.abort()))
      throw error
    }
  }

  return {
    samples,
    before: () => each('before'),
    run: () => each('run'),
    after: async () => {
      await Promise.all(samples.map((sample) => sample.after()))
    },
  }
}

export function setup({
  countRenders = false,
  workload = 'links',
  shell = false,
  turns = 4,
  update,
}: {
  countRenders?: boolean
  workload?: Workload
  shell?: boolean
  turns?: number | 'cached'
  update?: Update
} = {}) {
  const links = workload === 'links'
  const file = links ? 'fixture' : workload === 'split' ? 'split' : 'matches'
  // Compile once, outside measurement. Evaluation below creates fresh objects
  // in each window's realm; neither the payload nor module state is reused.
  const artifact: FixtureArtifact = JSON.parse(
    readFileSync(new URL(`./dist/${file}.json`, import.meta.url), 'utf8'),
  )
  const clientPath = new URL('./dist/client/client.js', import.meta.url)
  const clientScript = new Script(readFileSync(clientPath, 'utf8'), {
    filename: fileURLToPath(clientPath),
  })
  const bootstrapScripts =
    workload === 'react'
      ? []
      : artifact.scripts.map(
          (source, index) =>
            new Script(source, {
              filename: `hydration-bootstrap-${index}.js`,
            }),
        )
  let current: Awaited<ReturnType<typeof prepare>> | undefined

  async function prepare() {
    const errors: Array<string> = []
    const virtualConsole = new VirtualConsole()
    virtualConsole.on('jsdomError', (error) => errors.push(String(error)))
    virtualConsole.on('error', (...args) =>
      errors.push(args.map(String).join(' ')),
    )
    const dom = new JSDOM(artifact.html, {
      url: `http://localhost${clientUrl}`,
      runScripts: 'outside-only',
      virtualConsole,
    })
    const immediates = new Set<NodeJS.Immediate>()
    const scheduler = { tasks: 0 }
    try {
      Object.assign(dom.window, {
        Response,
        TextEncoder,
        TextDecoder,
        ReadableStream,
        WritableStream,
        TransformStream,
        // Let React's production scheduler use the same task-turn primitive as
        // the existing Node client benchmarks, without a real-delay timer.
        setImmediate(
          callback: (...args: Array<unknown>) => void,
          ...args: Array<unknown>
        ) {
          scheduler.tasks++
          const handle = setImmediate(() => {
            immediates.delete(handle)
            callback(...args)
          })
          immediates.add(handle)
          return handle
        },
        clearImmediate(handle: NodeJS.Immediate) {
          immediates.delete(handle)
          clearImmediate(handle)
        },
        fetch() {
          throw new Error('Hydration attempted a network request')
        },
        scrollTo() {},
      })
      dom.window.performance.now = () => schedulerTime
      const context = dom.getInternalVMContext()
      // jsdom has no layout/scroll implementation; only hydration CPU is measured.
      dom.window.HTMLElement.prototype.scrollIntoView = () => {}
      clientScript.runInContext(context)
      const app = (dom.window as unknown as { HydrationBenchmark: ClientApp })
        .HydrationBenchmark
      assert.equal(app.serverEnvironment, false)
      const anchors = Array.from(dom.window.document.querySelectorAll('a'))
      const scriptElements = Array.from(
        dom.window.document.querySelectorAll('script'),
      )
      if (workload === 'react') {
        // Match the DOM left by the self-removing bootstrap, without running it.
        for (const script of scriptElements) {
          script.remove()
        }
      }
      const executingScript = { current: null as HTMLScriptElement | null }
      Object.defineProperty(dom.window.document, 'currentScript', {
        configurable: true,
        get: () => executingScript.current,
      })
      assert.equal(
        anchors.length,
        links ? ordinaryLinkCount + hashLinkCount : 0,
      )
      const content = dom.window.document.getElementById('hydration-content')
      assert.ok(content)
      const header = dom.window.document.getElementById('shell')
      const rows = links ? [] : Array.from(content.querySelectorAll('span'))
      const selection = dom.window.document.getElementById('selection')
      if (!links) {
        assert.ok(header)
        assert.ok(selection)
        assert.equal(rows.length, readers)
      }
      // Finish jsdom's initial document lifecycle before opening the measure.
      await documentLoaded(dom.window)
      assert.equal(dom.window.document.readyState, 'complete')
      assert.equal(app.ready(), false)
      return {
        dom,
        context,
        app,
        anchors,
        content,
        header,
        selection,
        rows,
        scriptElements,
        executingScript,
        immediates,
        scheduler,
        errors,
        started: false,
        completed: false,
        failed: false,
      }
    } catch (error) {
      for (const handle of immediates) {
        clearImmediate(handle)
      }
      dom.window.close()
      throw error
    }
  }

  async function before() {
    if (current) {
      throw new Error('Previous hydration sample was not disposed')
    }
    current = await prepare()
    if (update) {
      try {
        await hydrateSample(current)
        validate()
      } catch (error) {
        await abort()
        throw error
      }
    }
  }

  async function hydrateSample(sample: Awaited<ReturnType<typeof prepare>>) {
    // HTML parsing/module evaluation are already done. Payload execution,
    // router initialization/restoration and React hydration are measured.
    for (let index = 0; index < bootstrapScripts.length; index++) {
      // SSR bootstrap scripts remove their own script element after running.
      sample.executingScript.current = sample.scriptElements[index]!
      try {
        bootstrapScripts[index]!.runInContext(sample.context)
      } finally {
        sample.executingScript.current = null
      }
    }
    await settleHydration(
      sample.app.start(countRenders, workload, shell, turns),
      shell ? undefined : () => sample.immediates.size === 0,
      () => {
        const progress = sample.app.snapshot()
        return JSON.stringify({
          diagnostics: progress.diagnostics,
          errors: [...sample.errors, ...progress.errors],
          restoredMatches: progress.matches?.length,
          pendingSchedulerCallbacks: sample.immediates.size,
        })
      },
    )
    if (sample.errors.length) {
      throw new Error(sample.errors.join('\n'))
    }
    if (links) {
      assert.ok(
        sample.app.ready(),
        'Hydration committed without the expected active links',
      )
    }
  }

  async function run() {
    const sample = current
    if (!sample || sample.started) {
      throw new Error('Hydration requires a newly prepared sample')
    }
    sample.started = true
    try {
      if (update) {
        await settleHydration(
          sample.app.update(update),
          () => sample.immediates.size === 0,
          () => 'update pending',
        )
      } else {
        await hydrateSample(sample)
      }
      sample.completed = true
    } catch (error) {
      sample.failed = true
      throw error
    }
  }

  function snapshot() {
    if (!current) {
      throw new Error('No hydration sample')
    }
    // Normalize realm prototypes only for untimed assertions.
    return JSON.parse(JSON.stringify(current.app.snapshot())) as ReturnType<
      ClientApp['snapshot']
    >
  }

  function schedulerTasks() {
    if (!current) {
      throw new Error('No hydration sample')
    }
    return current.scheduler.tasks
  }

  function validate(change?: Update) {
    assert.ok(current)
    const { dom, anchors, content, errors } = current
    const doc = dom.window.document
    const result = snapshot()
    assert.deepEqual(errors, [])
    assert.deepEqual(result.errors, [])
    assert.equal(result.diagnostics.beforeLoads, 0)
    assert.equal(result.diagnostics.mounted, true)
    const navigation = change && change !== 'render'
    const team = change === 'team' ? 'team-8' : 'team-7'
    const section = change === 'sibling' ? 'archive' : 'items'
    const view = change === 'loaderDeps' ? 'details' : 'summary'
    assert.equal(result.diagnostics.loaders, navigation ? 1 : 0)
    if (workload !== 'react') {
      assert.equal(
        result.location,
        navigation
          ? `/teams/${team}/${section}/item-42?view=${view}`
          : clientUrl,
      )
      assert.equal(result.matches?.length, 3)
      for (const match of result.matches) {
        assert.equal(match.status, 'success')
      }
    }
    assert.equal(doc.getElementById('hydration-content'), content)
    if (!links) {
      const selection = navigation
        ? `${section}:item-42:${view}`
        : initialSelection
      if (workload !== 'react') {
        assert.equal(result.matches?.[2]!.loaderData, selection)
      }
      const button = doc.getElementById('selection')!
      assert.equal(button, current.selection)
      assert.equal(button.textContent, selection)
      button.click()
      const clicked = current.app.snapshot().diagnostics
      assert.equal(
        clicked.selectionClicks,
        result.diagnostics.selectionClicks + 1,
      )
      assert.equal(clicked.selection, selection)
      assert.equal(result.diagnostics.mounts, 1)
      assert.equal(result.diagnostics.shell, true)
      assert.equal(result.diagnostics.chunkLoads, workload === 'split' ? 1 : 0)
      assert.equal(doc.getElementById('shell'), current.header)
      const rows = content.querySelectorAll('span')
      assert.equal(rows.length, readers)
      for (const [index, row] of current.rows.entries()) {
        assert.equal(rows[index], row)
        assert.equal(row.className, change === 'render' ? 'compact' : 'regular')
        assert.equal(row.textContent, team)
      }
      return
    }
    assert.ok(result.matches)
    for (const match of result.matches) {
      assert.deepEqual(match.context.viewer, {
        id: 'viewer-3',
        name: 'Ada',
        role: 'editor',
      })
    }
    assert.deepEqual(result.matches[1]!.context.team, {
      id: 'team-7',
      member: 'viewer-3',
    })
    assert.deepEqual(result.matches[2]!.context.permissions, { edit: true })
    assert.deepEqual(result.matches[1]!.loaderData, {
      title: 'Team team-7',
      categories: ['open', 'closed'],
    })
    const data = result.matches[2]!.loaderData as {
      owner: string
      selected: string
      rows: Array<{
        id: string
        label: string
        details: { score: number; open: boolean }
      }>
    }
    assert.equal(data.owner, 'viewer-3')
    assert.equal(data.selected, 'item-42')
    assert.equal(data.rows.length, ordinaryLinkCount)
    assert.equal(doc.querySelectorAll('a').length, anchors.length)
    assert.equal(doc.getElementById('viewer')?.textContent, 'Ada')
    assert.equal(doc.getElementById('permission')?.textContent, 'Editable')
    for (const anchor of anchors) {
      assert.equal(doc.getElementById(anchor.id), anchor)
    }
    for (let index = 0; index < ordinaryLinkCount; index++) {
      const anchor = doc.getElementById(`ordinary-item-${index}`)!
      assert.equal(
        anchor.getAttribute('href'),
        `/teams/team-7/items/item-${index}?view=summary`,
      )
      assert.equal(anchor.textContent, `Item ${index}`)
      assert.equal(
        anchor.getAttribute('data-status'),
        index === 42 ? 'active' : null,
      )
      assert.deepEqual(data.rows[index], {
        id: `item-${index}`,
        label: `Item ${index}`,
        details: { score: index * 3, open: index % 2 === 0 },
      })
    }
    for (let index = 0; index < hashLinkCount; index++) {
      assert.equal(
        doc.getElementById(`hash-${index}`)?.getAttribute('data-status'),
        index % 2 === 0 ? 'active' : null,
      )
    }
    doc
      .getElementById('interactive')!
      .dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
    assert.equal(
      current.app.snapshot().diagnostics.clicks,
      result.diagnostics.clicks + 1,
    )
  }

  async function abort() {
    if (current) {
      current.failed = true
      await after()
    }
  }

  async function after() {
    const sample = current
    if (!sample) {
      return
    }
    try {
      if (!sample.failed) {
        assert.ok(sample.completed, 'Hydration sample was not completed')
        if (!links) {
          const clicks = sample.app.snapshot().diagnostics.clicks
          sample.header!.click()
          assert.equal(sample.app.snapshot().diagnostics.clicks, clicks + 1)
        }
        if (shell) {
          await settleHydration(
            sample.app.leaf!,
            () => sample.immediates.size === 0,
            () => 'leaf pending',
          )
        }
        validate(update)
      }
    } finally {
      current = undefined
      try {
        sample.app.dispose()
        // Unmount work and its scheduled effects stay outside the measure.
        await turn()
        await turn()
      } finally {
        for (const handle of sample.immediates) {
          clearImmediate(handle)
        }
        sample.dom.window.close()
      }
    }
  }

  return {
    before,
    run,
    after,
    abort,
    snapshot,
    schedulerTasks,
  }
}
