import { test } from 'vitest'
import { benchLink } from '../../linkBenchmark'
import * as workload from '../shared'
import { setup } from './setup'

benchLink(test, 'client-link-churn', setup, workload, 'active-intent')
