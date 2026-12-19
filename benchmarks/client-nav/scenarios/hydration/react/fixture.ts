export const ordinaryLinkCount = 192
export const hashLinkCount = 8
export const serverUrl = '/teams/team-7/items/item-42?view=summary'
export const clientUrl = `${serverUrl}#details`
export const readers = 32
export type Workload =
  | 'links'
  | 'from'
  | 'nearest'
  | 'bound'
  | 'bound-default'
  | 'split'
  | 'react'
export type Update = 'loaderDeps' | 'sibling' | 'render' | 'team'
export const initialSelection = 'items:item-42:summary'

export interface Diagnostics {
  beforeLoads: number
  loaders: number
  mounted: boolean
  clicks: number
  selectionClicks: number
  selection?: string
  ordinaryRenders: number
  hashRenders: number
  countRenders: boolean
  shell: boolean
  chunkLoads: number
  chunkReady: boolean
  order: Array<string>
  mounts: number
  renders: number
}

export function createDiagnostics(countRenders = false): Diagnostics {
  return {
    beforeLoads: 0,
    loaders: 0,
    mounted: false,
    clicks: 0,
    selectionClicks: 0,
    ordinaryRenders: 0,
    hashRenders: 0,
    countRenders,
    shell: false,
    chunkLoads: 0,
    chunkReady: false,
    order: [],
    mounts: 0,
    renders: 0,
  }
}

export interface FixtureArtifact {
  html: string
  scripts: Array<string>
}
