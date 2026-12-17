import { test } from 'vitest'
import { benchLink } from '../../linkBenchmark'
import * as workload from '../shared'
import { setupFuture } from './setup'

benchLink(test, 'client-link-mount', setupFuture, workload, 'active-intent')
