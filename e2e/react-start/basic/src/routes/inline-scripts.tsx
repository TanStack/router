import { createFileRoute } from '@tanstack/react-router'

const record =
  '(window.INLINE_SCRIPT_ORDER ??= []).push(document.currentScript.id)'

export const Route = createFileRoute('/inline-scripts')({
  head: () => ({
    scripts: [
      {
        children:
          'window.INLINE_SCRIPT_1 = true; console.log("Inline script 1 executed");',
      },
      {
        children:
          'window.INLINE_SCRIPT_2 = "test"; console.log("Inline script 2 executed");',
        type: 'text/javascript',
      },
      { id: 'legacy-first', children: record, noModule: true },
      { id: 'before', children: record },
      { id: 'after', children: record },
      { id: 'legacy-last', children: record, noModule: true },
    ],
  }),
  component: InlineScriptsComponent,
})

function InlineScriptsComponent() {
  return (
    <div className="p-2">
      <h3 data-testid="inline-scripts-test-heading">Inline Scripts Test</h3>
      <p>This route tests inline script duplication prevention.</p>
    </div>
  )
}
