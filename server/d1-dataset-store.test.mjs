import assert from 'node:assert/strict'
import test from 'node:test'
import { readMonthlyMetrics, setPrimaryDatabase } from './d1-dataset-store.mjs'

const makeDatabase = (results) => {
  const calls = []
  return {
    calls,
    prepare(sql) {
      return {
        bind(...parameters) {
          calls.push({ sql, parameters })
          return { all: async () => ({ results }) }
        },
      }
    },
  }
}

test('readMonthlyMetrics returns null when D1 is not configured', async () => {
  setPrimaryDatabase(null)
  assert.equal(await readMonthlyMetrics({ collection: 'payroll', year: 2026 }), null)
})

test('readMonthlyMetrics groups rows and converts availability flags', async () => {
  const database = makeDatabase([
    { year: 2026, month: 1, metric_key: 'gross', metric_value: 1234.5, metadata_json: '{"source":"CSV"}' },
    { year: 2026, month: 1, metric_key: 'available', metric_value: 1, metadata_json: '{}' },
    { year: 2026, month: 1, metric_key: 'thirteenthAvailable', metric_value: 0, metadata_json: '{}' },
    { year: 2026, month: 2, metric_key: 'rows', metric_value: 20, metadata_json: '{}' },
  ])
  setPrimaryDatabase(database)

  const result = await readMonthlyMetrics({ collection: 'payroll', year: 2026, month: 12, exactYear: true })

  assert.deepEqual(result, [
    { year: 2026, month: 1, gross: 1234.5, source: 'CSV', available: true, thirteenthAvailable: false },
    { year: 2026, month: 2, rows: 20 },
  ])
  assert.equal(database.calls.length, 1)
  assert.match(database.calls[0].sql, /m\.year = \? AND m\.month <= \?/)
  assert.deepEqual(database.calls[0].parameters, ['payroll', 2026, 12])
})

test('readMonthlyMetrics returns null for a missing table to preserve asset fallback', async () => {
  const database = {
    prepare() {
      return { bind: () => ({ all: async () => { throw new Error('no such table: monthly_metrics') } }) }
    },
  }
  setPrimaryDatabase(database)
  assert.equal(await readMonthlyMetrics({ collection: 'servers', year: 2025 }), null)
})

test('readMonthlyMetrics propagates unexpected D1 failures', async () => {
  const database = {
    prepare() {
      return { bind: () => ({ all: async () => { throw new Error('database unavailable') } }) }
    },
  }
  setPrimaryDatabase(database)
  await assert.rejects(readMonthlyMetrics({ collection: 'servers', year: 2025 }), /database unavailable/)
})

test.after(() => setPrimaryDatabase(null))
