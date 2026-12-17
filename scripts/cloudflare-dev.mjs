import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const child = spawn(process.execPath, [vite, '--config', path.join(root, 'vite.config.ts'), ...process.argv.slice(2)], {
  cwd: root,
  env: { ...process.env, CLOUDFLARE_DEV: '1' },
  stdio: 'inherit',
})

child.on('error', (error) => {
  console.error(`Could not start Cloudflare development server: ${error.message}`)
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1)
})
