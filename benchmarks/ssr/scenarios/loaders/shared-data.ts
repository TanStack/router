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

export function makeLevelData(source: string, page: number): LevelData {
  const safePage = page | 0
  const key = `${source.slice(0, 3)}${safePage}`

  return {
    items: Array.from({ length: 50 }, (_, index) => ({
      id: `${index.toString(36)}-${key}`,
      name: `${source}:${safePage}:item-${index}`,
      flags: (safePage + index) & 15,
    })),
    meta: {
      source,
      page: safePage,
      label: `source ${source} page ${safePage}`,
    },
  }
}
