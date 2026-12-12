import { scenario as linksHeavy } from '../links-heavy/scenario.ts'
import type { Scenario } from '../../src/protocol.ts'

// links-heavy whose list loaders resolve 20 ms after they start: shows how
// work before the loader starts adds to click → data → paint.
export const scenario: Scenario = {
  ...linksHeavy,
  extra: true,
  name: 'links-fetch',
  primary: ['paint', 'commit'],
  description:
    '500 mounted <Link>s, list loaders that resolve after 20 ms (fetch-like)',
}
