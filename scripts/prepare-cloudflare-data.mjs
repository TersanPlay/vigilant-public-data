import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicData = path.join(root, 'public', 'data')
const datasets = {
  payroll: 'Folha-de-pagamento_2015-2026_CSV',
  thirteenth: 'Folha-de-pagamento_13o_2015-2026_CSV',
  servers: 'Servidores-e-Vereadores_2015-2026_CSV',
}

const csvFiles = async (directory) => {
  const files = []
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await csvFiles(fullPath))
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.csv')) files.push(fullPath)
  }
  return files
}

await fs.mkdir(publicData, { recursive: true })

for (const collection of ['payroll', 'thirteenth']) {
  const source = path.join(root, datasets[collection])
  const destination = path.join(publicData, datasets[collection])
  await fs.mkdir(destination, { recursive: true })
  for (const file of await csvFiles(source)) {
    const relative = path.relative(source, file)
    const target = path.join(destination, relative)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.copyFile(file, target)
  }
}

const serverSource = path.join(root, datasets.servers)
const serverFiles = await csvFiles(serverSource)
const bundle = { snapshotAt: '2026-12-14T00:00:00-03:00', files: {} }
for (const file of serverFiles) {
  const relative = path.relative(serverSource, file).split(path.sep).join('/')
  bundle.files[relative] = await fs.readFile(file, 'utf8')
}
await fs.writeFile(path.join(publicData, 'servers-bundle.json'), JSON.stringify(bundle), 'utf8')

const totalBytes = Object.values(bundle.files).reduce((total, contents) => total + Buffer.byteLength(contents), 0)
console.log(`Cloudflare dataset ready: ${serverFiles.length} server CSVs bundled (${(totalBytes / 1024 / 1024).toFixed(1)} MiB raw).`)
