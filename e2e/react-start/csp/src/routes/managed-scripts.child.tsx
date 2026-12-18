import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/managed-scripts/child')({
  head: () => ({
    scripts: [
      { src: '/managed.js?one' },
      {
        id: 'managed-data',
        type: 'text/plain',
        children: 'window.recordScript?.("data", document.currentScript.nonce)',
      },
    ],
  }),
  scripts: () => [
    { src: '../managed.js?one' },
    { src: '/managed.js?two' },
    {
      id: 'managed-child',
      children: 'window.recordScript?.("child", document.currentScript.nonce)',
    },
  ],
})
