import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceProgressiveList } from './progressive-list.mjs'

const makePage = (page, totalPages) => ({
  pagination: { total_pages: totalPages },
  results: [{ id: page, page }],
})

test('advanceProgressiveList resumes from its saved page cursor', async () => {
  const first = await advanceProgressiveList(null, async (page) => makePage(page, 4), { maxPages: 2 })
  assert.equal(first.complete, false)
  assert.equal(first.checkpoint.nextPage, 3)
  assert.deepEqual(first.checkpoint.rows.map((row) => row.id), [1, 2])

  const second = await advanceProgressiveList(first.checkpoint, async (page) => makePage(page, 4), { maxPages: 2 })
  assert.equal(second.complete, true)
  assert.equal(second.checkpoint.nextPage, 5)
  assert.deepEqual(second.checkpoint.rows.map((row) => row.id), [1, 2, 3, 4])
})

test('advanceProgressiveList keeps completed pages when the Worker budget is reached', async () => {
  const result = await advanceProgressiveList(null, async (page) => {
    if (page === 3) throw new Error('SAPL request budget exceeded for this Worker invocation')
    return makePage(page, 5)
  }, { maxPages: 5 })

  assert.equal(result.complete, false)
  assert.equal(result.budgetLimited, true)
  assert.equal(result.checkpoint.nextPage, 3)
  assert.deepEqual(result.checkpoint.rows.map((row) => row.id), [1, 2])
})

test('advanceProgressiveList propagates source errors that are not budget limits', async () => {
  await assert.rejects(
    advanceProgressiveList(null, async () => { throw new Error('SAPL respondeu com status 503') }),
    /SAPL respondeu com status 503/,
  )
})
