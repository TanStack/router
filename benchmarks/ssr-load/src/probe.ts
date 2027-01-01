// Preloaded into every server. Reports its own CPU use when the load client asks.
import { performance } from 'node:perf_hooks'

export interface ServerUsage {
  cpuMs: number
  rss: number
  idle: number
  active: number
}

process.on('message', (message) => {
  if (message === 'ssr-load:usage') {
    const { user, system } = process.cpuUsage()
    const { idle, active } = performance.eventLoopUtilization()
    const usage: ServerUsage = {
      cpuMs: (user + system) / 1000,
      rss: process.memoryUsage.rss(),
      idle,
      active,
    }
    process.send!(usage)
  }
})
