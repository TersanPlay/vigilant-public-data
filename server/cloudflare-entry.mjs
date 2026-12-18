import { env } from 'cloudflare:workers'
import { httpServerHandler } from 'cloudflare:node'
import { getActiveDatasetVersion, setPrimaryDatabase } from './d1-dataset-store.mjs'
import { handleDatasetSyncRequest } from './d1-dataset-importer.mjs'
import { createLegislationCatalogStore } from './legislation-catalog-store.mjs'

process.env.CLOUDFLARE_WORKER = '1'
setPrimaryDatabase(env.DB)
let activeDataset = null
try {
  activeDataset = await getActiveDatasetVersion()
} catch (error) {
  console.warn(JSON.stringify({ event: 'dataset_version_lookup_failed', message: String(error?.message ?? error) }))
}
process.env.DATASET_SNAPSHOT_AT = activeDataset?.snapshot_at ?? env.DATASET_SNAPSHOT_AT ?? '2026-12-14T00:00:00-03:00'

const { app, runWithWorkerRequestContext, setDatasetAssetFetcher, setLegislationCatalogStore } = await import('./index.mjs')

setDatasetAssetFetcher((assetPath, init) => env.ASSETS.fetch(new Request(new URL(assetPath, 'https://assets.local'), init)))
setLegislationCatalogStore(createLegislationCatalogStore(env.RAW_SOURCES))
const server = app.listen(0)
const expressHandler = httpServerHandler(server)
const cachePolicyFor = (url) => {
  if (url.pathname === '/api/payroll' || url.pathname === '/api/servers') return { ttl: 60, staleTtl: 86400, versioned: true }
  if (url.pathname === '/api/legislation') return { ttl: 60, staleTtl: 86400 }
  if (/^\/api\/representatives\/\d+\/cabinet-staff$/.test(url.pathname)) return { ttl: 900, staleTtl: 86400 }
  if (/^\/api\/representatives\/\d+$/.test(url.pathname) && url.searchParams.get('summary') !== 'true') return { ttl: 900, staleTtl: 86400, partialTtl: 2 }
  return null
}

const withCacheStatus = (response, status) => {
  const headers = new Headers(response.headers)
  headers.set('x-public-data-cache', status)
  if (status === 'STALE') headers.set('x-public-data-stale', 'true')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

const cacheKey = (requestUrl, policy, version, stale = false) => {
  const keyUrl = new URL(requestUrl)
  if (policy.versioned) keyUrl.searchParams.set('__dataset_version', version ?? 'assets')
  if (stale) keyUrl.searchParams.set('__stale_fallback', '1')
  return new Request(keyUrl.toString(), { method: 'GET' })
}

const responseWithCacheTtl = (response, seconds) => {
  const headers = new Headers(response.headers)
  headers.set('cache-control', `public, max-age=0, s-maxage=${seconds}`)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

const safeCacheMatch = async (cache, key, path) => {
  try { return await cache.match(key) }
  catch (error) {
    console.warn(JSON.stringify({ event: 'api_cache_read_failed', path, message: String(error?.message ?? error).slice(0, 200) }))
    return null
  }
}

const handleCachedDataRequest = async (request, workerEnv, context) => {
  const url = new URL(request.url)
  const policy = request.method === 'GET' ? cachePolicyFor(url) : null
  if (!policy || !globalThis.caches?.default) {
    return expressHandler.fetch(request, workerEnv, context)
  }

  let datasetVersion = null
  if (policy.versioned) {
    try {
      const activeDataset = await getActiveDatasetVersion()
      datasetVersion = activeDataset?.id ?? process.env.DATASET_SNAPSHOT_AT ?? 'assets'
    } catch (error) {
      console.warn(JSON.stringify({ event: 'dataset_cache_version_lookup_failed', message: String(error?.message ?? error) }))
      datasetVersion = process.env.DATASET_SNAPSHOT_AT ?? 'assets'
    }
  }

  const cache = globalThis.caches.default
  const currentKey = cacheKey(url.toString(), policy, datasetVersion)
  const fallbackKey = cacheKey(url.toString(), policy, datasetVersion, true)
  const cached = await safeCacheMatch(cache, currentKey, url.pathname)
  if (cached) return withCacheStatus(cached, 'HIT')

  const startedAt = performance.now()
  const response = await expressHandler.fetch(request, workerEnv, context)
  const contentType = response.headers.get('content-type') ?? ''
  const completeProfile = url.pathname.startsWith('/api/representatives/')
    ? response.headers.get('x-public-data-completeness') === 'complete'
    : true
  if (response.ok && response.status === 200 && contentType.includes('application/json') && !completeProfile) {
    const stale = await safeCacheMatch(cache, fallbackKey, url.pathname)
    if (stale) return withCacheStatus(stale, 'STALE')
    if (policy.partialTtl) {
      const shortLivedPartial = responseWithCacheTtl(response.clone(), policy.partialTtl)
      context.waitUntil(cache.put(currentKey, shortLivedPartial).catch((error) => console.warn(JSON.stringify({ event: 'api_cache_write_failed', path: url.pathname, message: String(error?.message ?? error).slice(0, 200) }))))
      return withCacheStatus(response, 'PARTIAL')
    }
  }
  if (response.ok && response.status === 200 && contentType.includes('application/json') && completeProfile) {
    const cacheableResponse = responseWithCacheTtl(response.clone(), policy.ttl)
    const staleResponse = responseWithCacheTtl(response.clone(), policy.staleTtl)
    context.waitUntil(Promise.all([
      cache.put(currentKey, cacheableResponse),
      cache.put(fallbackKey, staleResponse),
    ]).catch((error) => console.warn(JSON.stringify({ event: 'api_cache_write_failed', path: url.pathname, message: String(error?.message ?? error).slice(0, 200) }))))
    if (response.status >= 500 || performance.now() - startedAt >= 3000) {
      console.warn(JSON.stringify({ event: 'api_request_slow_or_failed', path: url.pathname, status: response.status, durationMs: Math.round(performance.now() - startedAt) }))
    }
    return withCacheStatus(response, 'MISS')
  }

  if (response.status >= 500 || performance.now() - startedAt >= 3000) {
    console.warn(JSON.stringify({ event: 'api_request_slow_or_failed', path: url.pathname, status: response.status, durationMs: Math.round(performance.now() - startedAt) }))
  }
  const stale = await safeCacheMatch(cache, fallbackKey, url.pathname)
  if (stale) return withCacheStatus(stale, 'STALE')
  return withCacheStatus(response, 'BYPASS')
}

export default {
  async fetch(request, workerEnv, context) {
    const url = new URL(request.url)
    if (url.pathname === '/_ops/datasets/sync') return handleDatasetSyncRequest(request, workerEnv)
    return runWithWorkerRequestContext(request, () => handleCachedDataRequest(request, workerEnv, context), (promise) => context.waitUntil(promise))
  },
}
