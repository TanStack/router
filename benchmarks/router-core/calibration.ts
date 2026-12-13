import { defaultParseSearch } from '@tanstack/router-core'
import { coreBench } from './bench'
import { consumeBenchValue } from './helpers'

function parseBatch(): undefined {
  let total = 0
  for (let i = 0; i < 256; i++) {
    const result = defaultParseSearch('?page=2&sort=newest&available=true')
    total += Object.keys(result).length
  }
  consumeBenchValue(total)
}

const double = process.env.TSR_CPU_ARM === 'candidate'
coreBench('A/A', parseBatch)
coreBench('injected work', () => {
  parseBatch()
  if (double) {
    parseBatch()
  }
})
