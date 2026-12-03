// The prerender queue: each queue runs its own tasks, at most `concurrency` at once, and a rejected task does not
// stop the others.
import { expect, test } from 'vitest'
import { Queue } from '../src/queue'

test('two queues do not share their pending tasks', async () => {
  const ran: Array<string> = []
  const a = new Queue<void>({ concurrency: 2 })
  const b = new Queue<void>({ concurrency: 2 })
  void a.add(() => {
    ran.push('a')
  })
  const added = b.add(() => {
    ran.push('b')
  })

  await b.start()
  await added

  expect(ran).toEqual(['b'])
})

test('a started queue runs at most `concurrency` tasks at once, and settles once every task did', async () => {
  const queue = new Queue<number>({ concurrency: 2 })
  let running = 0
  let most = 0
  const task = (value: number) => async () => {
    running++
    most = Math.max(most, running)
    await new Promise((resolve) => setTimeout(resolve, 5))
    running--
    return value
  }
  const results = [1, 2, 3, 4, 5].map((value) => queue.add(task(value)))

  await queue.start()

  expect({ most, running, settled: queue.isSettled() }).toEqual({
    most: 2,
    running: 0,
    settled: true,
  })
  expect(await Promise.all(results)).toEqual([1, 2, 3, 4, 5])
})

test('a rejected task rejects its own promise, and the queue runs the tasks after it', async () => {
  const queue = new Queue<string>({ concurrency: 1 })
  const failing = queue.add(() => Promise.reject(new Error('task failed')))
  const next = queue.add(() => 'next')

  await queue.start()

  await expect(failing).rejects.toThrow('task failed')
  expect(await next).toBe('next')
})
