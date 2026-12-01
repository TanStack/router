/**
 * The `defineAsyncComponent(createClientOnlyFn(...))` fix a report prints for
 * a browser-only component a Vue SFC renders on the server, applied as
 * printed, builds and hydrates that component (R101): a named export of a
 * `*.client.*` module, and a client-only-marked SFC imported by hand.
 */
import vue from '@vitejs/plugin-vue'
import { pluginVue } from '@rsbuild/plugin-vue'
import { describe, expect, test } from 'vitest'
import { diagnosticPosition } from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../../file-end'
import { openTestPage } from '../../test-page'
import { buildStartShared, startBundlers } from '../../build-harness'
import { createStartHost } from '../../start-host'
import {
  expectViolationsAt,
  locationParts,
  rejection,
  reportedViolations,
} from '../../importProtection/start-apps'
import type { StartBuildError, StartBundler } from '../../build-harness'

const app = {
  'src/routes/__root.tsx': `import { defineComponent, h } from 'vue'
import { Body, HeadContent, Html, Outlet, Scripts, createRootRoute } from '@tanstack/vue-router'
export const Route = createRootRoute({
  component: defineComponent({
    setup: () => () =>
      h(Html, {}, () => [h('head', [h(HeadContent)]), h(Body, {}, () => [h(Outlet), h(Scripts)])]),
  }),
})
`,
  'src/routes/named.tsx': `import { createFileRoute } from '@tanstack/vue-router'
import Page from '../Named.vue'
export const Route = createFileRoute('/named')({ component: Page })
`,
  'src/routes/marked.tsx': `import { createFileRoute } from '@tanstack/vue-router'
import Page from '../Marked.vue'
export const Route = createFileRoute('/marked')({ component: Page })
`,
}

// The harness's client entry hydrates nothing.
const rsbuildEntries = {
  'src/client.ts': `import { createSSRApp } from 'vue'
import { StartClient, hydrateStart } from '@tanstack/vue-start/client'
hydrateStart().then((router) => {
  createSSRApp(StartClient, { router }).mount('#__app')
})
`,
  'src/server.ts': `export { default } from '@tanstack/vue-start/server-entry'\n`,
}

const bundlerConfig = (bundler: StartBundler) =>
  bundler === 'vite'
    ? { viteConfig: { plugins: [vue()] } }
    : { rsbuildConfig: { plugins: [pluginVue()] } }

const ui = `import { defineComponent, h } from 'vue'
export const Chart = defineComponent({ setup: () => () => h('b', { id: 'chart' }, 'VISIBLE CHART') })
export default defineComponent({ setup: () => () => h('i', { id: 'other' }, 'DIFFERENT WIDGET') })
`
const named = `<script setup>
import { Chart } from './ui.client'
</script>
<template><main><Chart /></main></template>
`

const chart = `<script setup>
// a chart that draws in the browser
import '@tanstack/vue-start/client-only'
</script>
<template><b id="marked-chart">MARKED CHART</b></template>
`
const marked = `<script setup>
import Chart from './Chart.vue'
</script>
<template><main><Chart /></main></template>
`

function printedFix(
  error: { diagnostics: Array<{ text: string }> },
  specifier: string,
) {
  const found = error.diagnostics
    .flatMap(({ text }) => [
      ...text.matchAll(
        /const (\w+) = (defineAsyncComponent\(createClientOnlyFn\(.*?\)\)) in the script/g,
      ),
    ])
    .find((m) => m[2]!.includes(`import('${specifier}')`))
  expect(
    found,
    `a report with the defineAsyncComponent fix of ${specifier}`,
  ).toBeTruthy()
  return {
    name: found![1]!,
    declaration: found![0].replace(/ in the script$/, ''),
  }
}

const fixedPage = ({ name, declaration }: ReturnType<typeof printedFix>) =>
  `<script setup>
import { defineAsyncComponent } from 'vue'
import { createClientOnlyFn } from '@tanstack/vue-start'
import { ClientOnly } from '@tanstack/vue-router'
${declaration}
</script>
<template><main><ClientOnly><${name} /></ClientOnly></main></template>
`

const fixedApp = (bundler: StartBundler, files: Record<string, string>) =>
  bundler === 'vite'
    ? createStartHost({
        framework: 'vue',
        serve: false,
        files: { ...app, ...files },
        start: { importProtection: { enabled: true } },
      })
    : buildStartShared({
        bundler,
        framework: 'vue',
        files: { ...rsbuildEntries, ...app, ...files },
        ...bundlerConfig(bundler),
      })

describe.each(startBundlers)('%s build', (bundler) => {
  let built: Promise<{ error: StartBuildError; url: string }> | undefined
  const openFixed = closeAfterAll()
  const both = () =>
    (built ??= (async () => {
      const error = await rejection(
        buildStartShared({
          bundler,
          framework: 'vue',
          files: {
            ...rsbuildEntries,
            ...app,
            'src/ui.client.ts': ui,
            'src/Named.vue': named,
            'src/Chart.vue': chart,
            'src/Marked.vue': marked,
          },
          ...bundlerConfig(bundler),
        }),
      )
      const fixed = await openFixed(async () =>
        fixedApp(bundler, {
          'src/ui.client.ts': ui,
          'src/Named.vue': fixedPage(printedFix(error, './ui.client')),
          'src/Chart.vue': chart,
          'src/Marked.vue': fixedPage(printedFix(error, './Chart.vue')),
        }),
      )
      if ('violations' in fixed) {
        expect(fixed.violations).toEqual([])
      }
      return { error, url: (await fixed.preview()).url }
    })())
  const reportsOf = (error: StartBuildError, file: string) => {
    const importers = reportedViolations(error).map(
      ({ importer }) => locationParts(importer).file,
    )
    return {
      root: error.root,
      diagnostics: error.diagnostics,
      violations: error.violations.filter((_, i) => importers[i] === file),
    }
  }
  const importAt = (file: string, source: string, needle: string) => {
    const { line, column } = diagnosticPosition(source, needle)
    return `${file}:${line}:${column}`
  }
  const open = async (url: string, route: string) =>
    openTestPage(new URL(route, url).href)

  test("the fix of a named import of a *.client.* component hydrates that component, not the module's default", async () => {
    const { error, url } = await both()
    expectViolationsAt(reportsOf(error, 'src/Named.vue'), [
      {
        environment: 'server',
        use: importAt('src/Named.vue', named, "'./ui.client'"),
      },
    ])
    const browser = await open(url, '/named')
    await browser.waitForText('VISIBLE CHART', { selector: '#chart' })
    expect(await browser.text('main')).not.toContain('DIFFERENT WIDGET')
    expect(await browser.text('main')).not.toContain('MARKED CHART')
  })

  // (its marker is read by its own compile only: the import is not read, the
  // SFC is its own violation, SPEC J6.6, located at the importer's import)
  test('a client-only SFC imported by hand is reported, located at its importer, and the fix hydrates it', async () => {
    const { error, url } = await both()
    expectViolationsAt(reportsOf(error, 'src/Chart.vue'), [
      { environment: 'server', use: 'src/Chart.vue' },
    ])
    expect(error.diagnostics.map(({ text }) => text).join('\n')).toContain(
      importAt('src/Marked.vue', marked, "'./Chart.vue'"),
    )
    const browser = await open(url, '/marked')
    await browser.waitForText('MARKED CHART', { selector: '#marked-chart' })
    expect(await browser.text('main')).not.toContain('VISIBLE CHART')
  })

  test('the failed build reports the named import and the SFC, and nothing else', async () => {
    const { error } = await both()
    expect(
      reportedViolations(error)
        .map(
          ({ environment, importer }) =>
            `${environment} ${locationParts(importer).file}`,
        )
        .sort(),
    ).toEqual(['server src/Chart.vue', 'server src/Named.vue'])
    expectViolationsAt(error, [
      {
        environment: 'server',
        use: importAt('src/Named.vue', named, "'./ui.client'"),
      },
      { environment: 'server', use: 'src/Chart.vue' },
    ])
  })
})
