import { env } from 'cloudflare:workers'
import { httpServerHandler } from 'cloudflare:node'

process.env.CLOUDFLARE_WORKER = '1'
process.env.DATASET_SNAPSHOT_AT = env.DATASET_SNAPSHOT_AT ?? '2026-12-14T00:00:00-03:00'

const { app, setDatasetAssetFetcher } = await import('./index.mjs')

setDatasetAssetFetcher((assetPath, init) => env.ASSETS.fetch(new Request(new URL(assetPath, 'https://assets.local'), init)))
const server = app.listen(0)

export default httpServerHandler(server)
