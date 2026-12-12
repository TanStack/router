export interface LevelDataItem {
  id: string
  name: string
  flags: number
}

export interface LevelData {
  items: Array<LevelDataItem>
  meta: {
    source: string
    page: number
    label: string
  }
}

function hashLevelInput(input: string, salt: number) {
  const len = input.length
  const head = len > 0 ? input.charCodeAt(0) : 0
  const mid = len > 2 ? input.charCodeAt(len >> 1) : head
  const tail = len > 1 ? input.charCodeAt(len - 1) : head
  return (
    (Math.imul((salt >>> 0) ^ (len * 31 + head), 2654435761) ^
      Math.imul(mid * 131 + tail, 2246822519)) >>>
    0
  )
}

export function makeLevelData(source: string, page: number): LevelData {
  const safePage = page | 0
  const seedInput = `${source}:${safePage}`
  const seed = hashLevelInput(seedInput, 0x9e3779b9)

  return {
    items: Array.from({ length: 50 }, (_, index) => {
      const hash = hashLevelInput(`${seedInput}:${index}`, seed + index)
      const hashLabel = (hash & 0xffff).toString(36)

      return {
        id: `${index.toString(36)}-${hashLabel}`,
        name: `${source}:${safePage}:item-${index}`,
        flags: hash & 15,
      }
    }),
    meta: {
      source,
      page: safePage,
      label: `source ${source} page ${safePage}`,
    },
  }
}
