import { bindings, defineConfig, defineWorker } from 'cf/config'

export default defineConfig({
  worker: defineWorker({
    name: 'parauapebas-aberta',
    entrypoint: './server/cloudflare-entry.mjs',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/files/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      DATASET_SNAPSHOT_AT: bindings.text('2026-12-14T00:00:00-03:00'),
    },
  }),
})
