import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { TRACKS, pageProblem } from './page.ts'

function page({
  slug = 'record-1',
  serial = randomUUID() as string,
  tracks = TRACKS,
} = {}) {
  const items = '<li>x</li>'.repeat(tracks)
  return `<html><main data-record="${slug}" data-serial="${serial}"><ol>${items}</ol></main></html>`
}

test('accepts a page only the first time its serial appears', () => {
  const serials = new Set<string>()
  const body = page()
  assert.equal(pageProblem('record-1', 200, body, serials), undefined)
  assert.match(pageProblem('record-1', 200, body, serials)!, /repeated serial/)
  assert.equal(pageProblem('record-1', 200, page(), serials), undefined)
})

test('rejects responses that are not the complete requested page', () => {
  const problem = (body: string, status = 200) =>
    pageProblem('record-1', status, body, new Set())
  assert.match(problem(page(), 500)!, /status 500/)
  assert.match(problem(page({ slug: 'record-10' }))!, /another record/)
  assert.match(problem(page({ tracks: TRACKS - 1 }))!, /tracks/)
  assert.match(problem(page().replace('</html>', ''))!, /incomplete/)
  assert.match(problem(page({ serial: '' }))!, /missing/)
})
