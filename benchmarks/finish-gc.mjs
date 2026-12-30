import { getHeapCodeStatistics } from 'node:v8'

// CodSpeed collects garbage right before it measures, but V8 can leave a part
// of that work to later allocations, which would be measured. Reading these
// statistics makes V8 complete it.
// Remove this file once a release contains
// https://github.com/CodSpeedHQ/codspeed-node/pull/130.
const { gc } = globalThis

globalThis.gc = () => {
  gc()
  getHeapCodeStatistics()
}
