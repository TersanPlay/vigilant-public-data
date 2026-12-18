const SCHEMA_VERSION = 1
const SNAPSHOT_KEY = 'sapl/legislation/v1/snapshot.json'
const PROGRESS_KEY = 'sapl/legislation/v1/progress.json'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const createLegislationCatalogStore = (bucket) => {
  if (!bucket || typeof bucket.get !== 'function' || typeof bucket.put !== 'function') return null

  const read = async (key, kind) => {
    const object = await bucket.get(key)
    if (!object) return null
    const value = await object.json()
    if (!isRecord(value) || value.schemaVersion !== SCHEMA_VERSION || value.kind !== kind) return null
    return value
  }

  const write = (key, kind, value) => bucket.put(key, JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    kind,
    ...value,
  }), { httpMetadata: { contentType: 'application/json; charset=utf-8' } })

  return {
    readSnapshot: () => read(SNAPSHOT_KEY, 'snapshot'),
    writeSnapshot: (snapshot) => write(SNAPSHOT_KEY, 'snapshot', { snapshot }),
    readProgress: () => read(PROGRESS_KEY, 'progress'),
    writeProgress: (checkpoint) => write(PROGRESS_KEY, 'progress', { checkpoint }),
    clearProgress: () => bucket.delete(PROGRESS_KEY),
  }
}

export const legislationCatalogKeys = { snapshot: SNAPSHOT_KEY, progress: PROGRESS_KEY }
