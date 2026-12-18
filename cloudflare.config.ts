import { bindings, defineConfig, defineWorker } from 'cf/config'

export default defineConfig({
  worker: defineWorker({
    name: 'vigilant-public-data',
    entrypoint: './server/cloudflare-entry.mjs',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
      headSamplingRate: 0.1,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1, persist: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/files/*', '/_ops/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: 'da1f3938-c935-45bd-a20d-4a336b52dde4', name: 'parauapebas-public-data' }),
      RAW_SOURCES: bindings.r2({ name: 'parauapebas-public-sources' }),
      DATASET_SNAPSHOT_AT: bindings.text('2026-12-14T00:00:00-03:00'),
    },
  }),
})
