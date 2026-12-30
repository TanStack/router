import { randomUUID } from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'

const titles = [
  'Harbour Lights',
  'Slow Train',
  'Copper Sky',
  'Second Winter',
  'Open Window',
  'Long Division',
  'Salt and Pine',
  'Borrowed Time',
  'Low Tide',
  'North Platform',
  'Glass Garden',
  'Last Ferry',
]

// Rotating the list and adding an ID makes every response different.
export const loadRecord = createServerFn({ method: 'GET' })
  .validator((slug: string) => slug)
  .handler(({ data: slug }) => {
    let offset = 0
    for (const letter of slug) {
      offset += letter.charCodeAt(0)
    }
    return {
      slug,
      serial: randomUUID(),
      tracks: titles.map((_, index) => {
        const id = (index + offset) % titles.length
        return { id, title: titles[id]! }
      }),
    }
  })
