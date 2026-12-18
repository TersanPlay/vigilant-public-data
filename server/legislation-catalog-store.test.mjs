import assert from 'node:assert/strict'
import test from 'node:test'
import { createLegislationCatalogStore, legislationCatalogKeys } from './legislation-catalog-store.mjs'

const memoryBucket = () => {
  const values = new Map()
  return {
    values,
    async get(key) {
      const value = values.get(key)
      return value === undefined ? null : { json: async () => JSON.parse(value) }
    },
    async put(key, value, options) {
      values.set(key, String(value))
      assert.equal(options.httpMetadata.contentType, 'application/json; charset=utf-8')
    },
    async delete(key) { values.delete(key) },
  }
}

test('catalog store persists and validates the last complete snapshot', async () => {
  const bucket = memoryBucket()
  const store = createLegislationCatalogStore(bucket)
  const snapshot = { time: 123, normaRows: [{ id: 10 }], typeRows: [], authorRows: [], subjectRows: [] }

  await store.writeSnapshot(snapshot)
  assert.deepEqual((await store.readSnapshot()).snapshot, snapshot)
  assert.equal(bucket.values.has(legislationCatalogKeys.snapshot), true)
})

test('catalog store resumes progress and clears it after completion', async () => {
  const store = createLegislationCatalogStore(memoryBucket())
  const checkpoint = { rows: [{ id: 1 }], nextPage: 2, totalPages: 4, complete: false }

  await store.writeProgress(checkpoint)
  assert.deepEqual((await store.readProgress()).checkpoint, checkpoint)
  await store.clearProgress()
  assert.equal(await store.readProgress(), null)
})

test('catalog store ignores unsupported schema versions', async () => {
  const bucket = memoryBucket()
  bucket.values.set(legislationCatalogKeys.snapshot, JSON.stringify({ schemaVersion: 999, kind: 'snapshot', snapshot: {} }))
  const store = createLegislationCatalogStore(bucket)
  assert.equal(await store.readSnapshot(), null)
})
